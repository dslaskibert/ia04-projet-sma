package station

import (
	"fmt"
	"math"
	"math/rand"
	"sync"

	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

var _ types.StationHandle = (*Station)(nil)

const inboxSize = 1000

type chargeRequest struct {
	carID     types.CarID
	neededKWh float64
	charged   float64
	cost      types.Cost
	pos       int
	arrivedAt types.SimTime
	reply     chan messages.StationReply
}

// une borne de recharge de la station
type Pump struct {
	PowerKW    float64
	Broken     bool
	Car        *chargeRequest
	repairLeft int
}

// Station : l'agent station
type Station struct {
	mu sync.Mutex

	id      types.StationID
	node    types.NodeID
	pumps   []Pump
	queue   []chargeRequest
	price   types.Price
	revenue types.Cost
	inbox   chan any
	tick    types.SimTime // dernier tour joué

	basePrice   types.Price
	pricing     PricingParams
	priceFactor float64     // tatonnement : prix / prix de base (voir pricing.go)
	toll        types.Price // congestion : dernier péage calculé

	// réseau électrique (nil = pas de réseau : toute la puissance, prix de base fixe)
	grid       *powergrid.Grid
	margin     types.Price // marge au-dessus du prix de gros
	powerRatio float64     // part de la puissance nominale accordée par le réseau pour ce tour

	failureProb   float64
	repairMinutes int
	rng           *rand.Rand

	servedCars      int
	energySold      float64
	totalWaitingMin int64
	completedWaits  int
}

// États d'une borne et d'une station, avec les valeurs du contrat d'Arthur
const (
	PumpAvailable = "available"
	PumpOccupied  = "occupied"
	PumpBroken    = "broken"

	StationOperational  = "operational"
	StationOutOfService = "out_of_service"
)

// PumpView : copie de l'état d'une borne (PumpState dans le contrat).

type PumpView struct {
	Status  string
	CarID   types.CarID
	PowerKW float64
}

// StationView : copie de l'état de la station, pour l'interface et les voitures
type StationView struct {
	ID          types.StationID
	Node        types.NodeID
	Tick        types.SimTime // dernier tour joué par la station
	Status      string        // StationOperational ou StationOutOfService
	NbPumps     int
	FreePumps   int
	QueueLength int
	Queue       []types.CarID // les voitures de la file, dans l'ordre (sans celles qui sont branchées)
	Pumps       []PumpView    // les bornes, dans l'ordre
	Price       types.Price   // prix actuel, en euros par kWh
	Revenue     types.Cost    // en euros

	// compteurs cumulés depuis le début de la simu
	ServedCars      int     // recharges terminées (finies ou arrêtées avant la fin)
	EnergySoldKWh   float64 // énergie vendue
	TotalWaitingMin int64   // somme des attentes terminées, en minutes
	CompletedWaits  int     // nombre d'attentes terminées : attente moyenne = TotalWaitingMin / CompletedWaits
}

// NewStation crée une station avec nbPumps bornes de puissance powerKW, au prix fixe price.
// Le prix dynamique et les pannes s'activent ensuite avec SetPricing et SetFailures.
func NewStation(id types.StationID, node types.NodeID, nbPumps int, powerKW float64, price types.Price) *Station {
	pumps := make([]Pump, nbPumps)
	for i := range pumps {
		pumps[i].PowerKW = powerKW
	}
	return &Station{
		id:          id,
		node:        node,
		pumps:       pumps,
		price:       price,
		basePrice:   price,
		priceFactor: 1,
		powerRatio:  1,
		inbox:       make(chan any, inboxSize),
	}
}

func (s *Station) SetFailures(ratePerHour float64, repairMinutes int, rng *rand.Rand) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if rng == nil {
		rng = rand.New(rand.NewSource(int64(s.id)))
	}
	s.failureProb = ratePerHour / 60
	s.repairMinutes = repairMinutes
	s.rng = rng
}

func (s *Station) ID() types.StationID {
	return s.id
}

func (s *Station) Position() types.NodeID {
	return s.node
}

func (s *Station) Inbox() chan<- any {
	return s.inbox
}

func (s *Station) receiveMessages(t types.SimTime) {
	for {
		select {
		case msg := <-s.inbox:
			switch m := msg.(type) {
			case messages.ArriveMessage:
				s.arrive(m, t)
			case messages.LeaveQueueMessage:
				s.leaveQueue(m.CarID, t)
			case messages.StopChargeMessage:
				s.stopCharge(m.CarID, t)
			case messages.StationBreakdownMessage:
				s.setBroken(m.Broken, t)
			default:
				fmt.Printf("[%s] tour %d : message inconnu %T, ignoré\n", s.Name(), t, msg)
			}
		default:
			return // la boîte est vide
		}
	}
}

func (s *Station) arrive(m messages.ArriveMessage, t types.SimTime) {
	req := chargeRequest{carID: m.CarID, neededKWh: m.NeededKWh, reply: m.ReplyChan, arrivedAt: t}

	if len(s.queue) == 0 {
		for i := range s.pumps {
			if !s.pumps[i].Broken && s.pumps[i].Car == nil {
				s.pumps[i].Car = &req
				s.completedWaits++ // elle n'a pas attendu : une attente de 0 minute
				fmt.Printf("[%s] tour %d : voiture %d branchée\n", s.Name(), t, m.CarID)
				s.notify(req.reply, messages.QueuePositionMessage{CarID: m.CarID, Position: 0, EstimatedWaitTicks: 0})
				return
			}
		}
	}

	req.pos = len(s.queue) + 1
	s.queue = append(s.queue, req)
	wait := s.estimateWait(req.pos)
	fmt.Printf("[%s] tour %d : voiture %d dans la file (position %d, attente estimée %d tours)\n", s.Name(), t, m.CarID, req.pos, wait)
	s.notify(req.reply, messages.QueuePositionMessage{CarID: m.CarID, Position: req.pos, EstimatedWaitTicks: wait})
}

// leaveQueue
func (s *Station) leaveQueue(carID types.CarID, t types.SimTime) {
	for i, req := range s.queue {
		if req.carID == carID {
			s.queue = append(s.queue[:i], s.queue[i+1:]...)
			fmt.Printf("[%s] tour %d : voiture %d quitte la file\n", s.Name(), t, carID)
			return
		}
	}
	// pas dans la file (déjà branchée ou inconnue) : on ne fait rien
	fmt.Printf("[%s] tour %d : voiture %d veut quitter la file mais n'y est pas\n", s.Name(), t, carID)
}

func (s *Station) stopCharge(carID types.CarID, t types.SimTime) {
	for i := range s.pumps {
		if s.pumps[i].Car != nil && s.pumps[i].Car.carID == carID {
			msg := s.finishCharge(i)
			fmt.Printf("[%s] tour %d : voiture %d arrête sa recharge (%.1f kWh, %.2f €)\n",
				s.Name(), t, carID, msg.EnergyGiven, float64(msg.Cost))
			return
		}
	}
	s.leaveQueue(carID, t)
}

func (s *Station) estimateWait(pos int) int {
	var free []float64  // pour chaque borne utilisable : dans combien de minutes elle est libre
	var power []float64 // et sa puissance (celle que le réseau accorde en ce moment)
	for _, p := range s.pumps {
		kW := p.PowerKW * s.powerRatio
		minutes := 0.0
		switch {
		case p.Broken && p.repairLeft == 0:
			continue // en panne, sans réparation prévue
		case p.Broken:
			minutes = float64(p.repairLeft) // libre quand elle sera réparée
		case p.Car != nil:
			minutes = p.Car.neededKWh / kW * 60
		}
		free = append(free, minutes)
		power = append(power, kW)
	}
	if len(free) == 0 {
		return -1
	}

	for i := 0; i < pos && i < len(s.queue); i++ {
		// la borne qui se libère le plus tôt
		k := 0
		for j := range free {
			if free[j] < free[k] {
				k = j
			}
		}
		if i == pos-1 {
			// arrondi au tour supérieur (le -1e-9 c'est encore pour les arrondis des float)
			return int(math.Ceil(free[k] - 1e-9))
		}
		free[k] += s.queue[i].neededKWh / power[k] * 60
	}
	return 0
}

func (s *Station) step(now types.SimTime) []messages.ChargeFinishedMessage {
	var finished []messages.ChargeFinishedMessage

	// 0. Pannes et réparations
	s.breakAndRepair(now)

	// 1. Recharger les voitures branchées, avec la part de puissance accordée par le réseau
	var requestedKW, usedKW float64
	for i := range s.pumps {
		p := &s.pumps[i]
		if p.Broken || p.Car == nil {
			continue
		}
		energy := p.PowerKW * s.powerRatio / 60 // kWh donnés en 1 minute
		requestedKW += p.PowerKW
		if energy > p.Car.neededKWh {
			energy = p.Car.neededKWh
		}
		p.Car.neededKWh -= energy
		p.Car.charged += energy

		p.Car.cost += s.cost(energy)
		s.revenue += s.cost(energy)
		s.energySold += energy
		usedKW += energy * 60

		if p.Car.neededKWh <= 1e-9 {
			finished = append(finished, s.finishCharge(i))
		}
	}

	for i := range s.pumps {
		if len(s.queue) == 0 {
			break
		}
		if !s.pumps[i].Broken && s.pumps[i].Car == nil {
			req := s.queue[0]
			s.queue = s.queue[1:]
			s.pumps[i].Car = &req
			// son attente est finie : elle a attendu du tour où elle a commencé à attendre
			// jusqu'à ce tour compris (elle ne recharge qu'à partir du tour suivant)
			s.totalWaitingMin += int64(now-req.arrivedAt) + 1
			s.completedWaits++
		}
	}

	// 3. Bilan au réseau électrique, puis nouveau prix
	s.reportToGrid(now, requestedKW, usedKW)
	s.updatePrice(now)

	// 4. Prévenir les voitures dont la position a changé pendant ce tour
	s.sendPositions()

	return finished
}

func (s *Station) breakAndRepair(now types.SimTime) {
	var bumped []chargeRequest // voitures dont la borne vient de casser
	for i := range s.pumps {
		p := &s.pumps[i]
		if p.Broken {
			if p.repairLeft > 0 {
				p.repairLeft--
				if p.repairLeft == 0 {
					p.Broken = false
					fmt.Printf("[%s] tour %d : borne p%d réparée\n", s.Name(), now, i+1)
				}
			}
			continue
		}
		if s.failureProb <= 0 || s.rng.Float64() >= s.failureProb {
			continue
		}
		fmt.Printf("[%s] tour %d : borne p%d en panne (réparation en %d min)\n", s.Name(), now, i+1, s.repairMinutes)
		if car := s.breakPump(i, now, s.repairMinutes); car != nil {
			bumped = append(bumped, *car)
		}
	}
	if len(bumped) > 0 {
		s.queue = append(bumped, s.queue...)
	}
}

// breakPump : la borne i casse. Si une voiture chargeait dessus, on la renvoie pour la remettre en tête de file
func (s *Station) breakPump(i int, now types.SimTime, repair int) *chargeRequest {
	p := &s.pumps[i]
	p.Broken = true
	p.repairLeft = repair
	if p.Car == nil {
		return nil
	}
	car := *p.Car
	car.arrivedAt = now // sa nouvelle attente commence maintenant
	p.Car = nil
	fmt.Printf("[%s] tour %d : voiture %d remise en tête de file\n", s.Name(), now, car.carID)
	return &car
}

// setBroken : panne ou réparation de toute la station, demandée depuis l'interface
// en panne, les bornes n'ont pas de réparation prévue : elles attendent qu'on répare la station
func (s *Station) setBroken(broken bool, now types.SimTime) {
	if !broken {
		for i := range s.pumps {
			s.pumps[i].Broken = false
			s.pumps[i].repairLeft = 0
		}
		fmt.Printf("[%s] tour %d : station réparée\n", s.Name(), now)
		return
	}

	fmt.Printf("[%s] tour %d : station en panne\n", s.Name(), now)
	var bumped []chargeRequest
	for i := range s.pumps {
		if car := s.breakPump(i, now, 0); car != nil {
			bumped = append(bumped, *car)
		}
	}
	if len(bumped) > 0 {
		s.queue = append(bumped, s.queue...)
	}
}

func (s *Station) finishCharge(i int) messages.ChargeFinishedMessage {
	car := s.pumps[i].Car
	msg := messages.ChargeFinishedMessage{
		CarID:       car.carID,
		EnergyGiven: car.charged,
		Cost:        car.cost,
	}
	s.notify(car.reply, msg)
	s.pumps[i].Car = nil
	s.servedCars++
	return msg
}

func (s *Station) sendPositions() {
	for i := range s.pumps {
		car := s.pumps[i].Car
		if car != nil && car.pos != 0 {
			car.pos = 0
			s.notify(car.reply, messages.QueuePositionMessage{CarID: car.carID, Position: 0, EstimatedWaitTicks: 0})
		}
	}
	for j := range s.queue {
		pos := j + 1
		if s.queue[j].pos != pos {
			s.queue[j].pos = pos
			s.notify(s.queue[j].reply, messages.QueuePositionMessage{
				CarID:              s.queue[j].carID,
				Position:           pos,
				EstimatedWaitTicks: s.estimateWait(pos),
			})
		}
	}
}

// cost prix de kWh kilowattheures, en euros (le prix de la station est en euros par kWh)
func (s *Station) cost(kWh float64) types.Cost {
	return types.Cost(kWh * float64(s.price))
}

// notify envoie une réponse à la voiture.

func (s *Station) notify(ch chan messages.StationReply, msg messages.StationReply) {
	if ch == nil {
		return
	}
	select {
	case ch <- msg:
	default:
		fmt.Printf("[%s] attention : impossible de prévenir la voiture %d (channel plein ?)\n", s.Name(), msg.ReplyFor())
	}
}

// freePumps nombre de bornes libres et en état de marche
func (s *Station) freePumps() int {
	n := 0
	for _, p := range s.pumps {
		if !p.Broken && p.Car == nil {
			n++
		}
	}
	return n
}

func (s *Station) Snapshot() StationView {
	s.mu.Lock()
	defer s.mu.Unlock()

	queue := make([]types.CarID, len(s.queue))
	for i, req := range s.queue {
		queue[i] = req.carID
	}

	status := StationOutOfService
	pumps := make([]PumpView, len(s.pumps))
	for i, p := range s.pumps {
		pumps[i] = PumpView{Status: PumpAvailable, PowerKW: p.PowerKW}
		if p.Broken {
			pumps[i].Status = PumpBroken
		} else {
			status = StationOperational // au moins une borne marche
		}
		if p.Car != nil {
			pumps[i].CarID = p.Car.carID
			if !p.Broken {
				pumps[i].Status = PumpOccupied
			}
		}
	}

	return StationView{
		ID:              s.id,
		Node:            s.node,
		Tick:            s.tick,
		Status:          status,
		NbPumps:         len(s.pumps),
		FreePumps:       s.freePumps(),
		QueueLength:     len(s.queue),
		Queue:           queue,
		Pumps:           pumps,
		Price:           s.price,
		Revenue:         s.revenue,
		ServedCars:      s.servedCars,
		EnergySoldKWh:   s.energySold,
		TotalWaitingMin: s.totalWaitingMin,
		CompletedWaits:  s.completedWaits,
	}
}
