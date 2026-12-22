package station

import (
	"context"
	"math"
	"math/rand"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// tour : fait faire un tour à la station "à la main", comme le ferait Start
func tour(s *Station, t types.SimTime) []messages.ChargeFinishedMessage {
	s.startTurn(t)
	s.receiveMessages(t)
	return s.step(t)
}

// reponses : récupère tout ce que la station a envoyé à une voiture (sans bloquer)
func reponses(ch chan messages.StationReply) []messages.StationReply {
	var out []messages.StationReply
	for {
		select {
		case r := <-ch:
			out = append(out, r)
		default:
			return out
		}
	}
}

// arrivee : le message qu'une voiture envoie en arrivant
func arrivee(id types.CarID, kwh float64, reply chan messages.StationReply) messages.ArriveMessage {
	return messages.ArriveMessage{CarID: id, NeededKWh: kwh, ReplyChan: reply}
}

// presque : pour comparer des float sans souci d'arrondi
func presque(a, b float64) bool {
	return math.Abs(a-b) < 1e-6
}

// Une voiture qui demande 30 kWh sur une borne de 50 kW doit mettre 36 minutes
// et payer 30 kWh x 0,30 € = 9 €
func TestRecharge(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	reply := make(chan messages.StationReply, 1)
	s.Inbox() <- arrivee(1, 30, reply)

	fin := 0
	for tick := 1; tick <= 100 && fin == 0; tick++ {
		tour(s, types.SimTime(tick))
		for _, r := range reponses(reply) {
			switch m := r.(type) {
			case messages.QueuePositionMessage:
				// au tour 1 la station doit dire "branchée" (position 0)
				if tick != 1 || m.Position != 0 {
					t.Errorf("tour %d : position %d, attendu position 0 au tour 1", tick, m.Position)
				}
			case messages.ChargeFinishedMessage:
				fin = tick
				if !presque(m.EnergyGiven, 30) || !presque(float64(m.Cost), 9) {
					t.Errorf("mauvais bilan : %+v", m)
				}
			}
		}
	}
	if fin != 36 {
		t.Errorf("recharge finie au tour %d, attendu 36", fin)
	}
	if !presque(float64(s.Snapshot().Revenue), 9) {
		t.Errorf("revenu = %.2f €, attendu 9 €", float64(s.Snapshot().Revenue))
	}
	if s.Snapshot().FreePumps != 1 {
		t.Errorf("la borne devrait être libre après la recharge")
	}
}

// Avec une seule borne, la 2e voiture attend dans la file puis passe après la 1re.
// Quand elle est branchée, la station la prévient (position 0).
func TestFileAttente(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	r2 := make(chan messages.StationReply, 2)
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, r2)

	tour(s, 1)
	if s.Snapshot().QueueLength != 1 {
		t.Fatalf("file = %d, attendu 1", s.Snapshot().QueueLength)
	}
	// la voiture 2 est 1re de la file et doit attendre que la voiture 1 finisse (36 tours)
	rep := reponses(r2)
	if len(rep) != 1 {
		t.Fatalf("la voiture 2 devrait avoir reçu sa position")
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 1 || m.EstimatedWaitTicks != 36 {
		t.Errorf("réponse = %+v, attendu position 1 et 36 tours d'attente", rep[0])
	}

	finVoiture := map[types.CarID]int{}
	branchee := 0 // tour où la voiture 2 apprend qu'elle est branchée
	for tick := 2; tick <= 100; tick++ {
		for _, d := range tour(s, types.SimTime(tick)) {
			finVoiture[d.CarID] = tick
		}
		for _, r := range reponses(r2) {
			if m, ok := r.(messages.QueuePositionMessage); ok && m.Position == 0 {
				branchee = tick
			}
		}
	}
	if branchee != 36 {
		t.Errorf("voiture 2 prévenue au tour %d, attendu 36 (quand la voiture 1 libère la borne)", branchee)
	}
	if finVoiture[1] != 36 || finVoiture[2] != 72 {
		t.Errorf("fins = %v, attendu voiture 1 au tour 36 et voiture 2 au tour 72", finVoiture)
	}
	if s.Snapshot().QueueLength != 0 {
		t.Errorf("la file devrait être vide à la fin")
	}
}

// Une voiture qui quitte la file laisse sa place à la suivante, qui est prévenue
func TestQuitterFile(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	r3 := make(chan messages.StationReply, 2)
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, r3)
	tour(s, 1)

	// la voiture 3 est 2e de la file : elle attend la voiture 1 puis la voiture 2
	if m, ok := reponses(r3)[0].(messages.QueuePositionMessage); !ok || m.Position != 2 || m.EstimatedWaitTicks != 72 {
		t.Errorf("voiture 3 : attendu position 2 et 72 tours d'attente")
	}

	s.Inbox() <- messages.LeaveQueueMessage{CarID: 2}
	tour(s, 2)
	if s.Snapshot().QueueLength != 1 {
		t.Errorf("file = %d, attendu 1 après le départ de la voiture 2", s.Snapshot().QueueLength)
	}
	// la voiture 3 passe 1re : la station lui envoie sa nouvelle position.
	// La voiture 1 a déjà chargé 2 minutes sur 36, il lui en reste 34.
	rep := reponses(r3)
	if len(rep) != 1 {
		t.Fatalf("la voiture 3 devrait recevoir 1 message, reçu %d", len(rep))
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 1 || m.EstimatedWaitTicks != 34 {
		t.Errorf("réponse = %+v, attendu position 1 et 34 tours d'attente", rep[0])
	}

	finVoiture := map[types.CarID]int{}
	for tick := 3; tick <= 100; tick++ {
		for _, d := range tour(s, types.SimTime(tick)) {
			finVoiture[d.CarID] = tick
		}
	}
	if finVoiture[3] != 72 || finVoiture[2] != 0 {
		t.Errorf("fins = %v, attendu voiture 3 au tour 72 et rien pour la voiture 2", finVoiture)
	}
}

// Une voiture peut partir avant d'avoir fini : elle reçoit le bilan de ce qu'elle a eu,
// la borne se libère et la voiture suivante est branchée (et prévenue) au même tour
func TestArreterRecharge(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	r1 := make(chan messages.StationReply, 2)
	r2 := make(chan messages.StationReply, 2)
	s.Inbox() <- arrivee(1, 30, r1)
	s.Inbox() <- arrivee(2, 30, r2)
	for tick := 1; tick <= 12; tick++ {
		tour(s, types.SimTime(tick))
	}
	reponses(r1) // on vide les positions reçues au tour 1
	reponses(r2)

	// en 12 minutes à 50 kW, la voiture 1 a eu 10 kWh (3 €) : elle s'en va
	s.Inbox() <- messages.StopChargeMessage{CarID: 1}
	tour(s, 13)

	rep := reponses(r1)
	if len(rep) != 1 {
		t.Fatalf("la voiture 1 devrait recevoir son bilan, reçu %d messages", len(rep))
	}
	if m, ok := rep[0].(messages.ChargeFinishedMessage); !ok || !presque(m.EnergyGiven, 10) || !presque(float64(m.Cost), 3) {
		t.Errorf("bilan = %+v, attendu 10 kWh et 3 €", rep[0])
	}
	rep = reponses(r2)
	if len(rep) != 1 {
		t.Fatalf("la voiture 2 devrait être prévenue qu'elle est branchée, reçu %d messages", len(rep))
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 0 {
		t.Errorf("voiture 2 : %+v, attendu position 0 (branchée)", rep[0])
	}
	if !presque(float64(s.Snapshot().Revenue), 3) {
		t.Errorf("revenu = %.2f €, attendu 3 €", float64(s.Snapshot().Revenue))
	}
}

// Si la voiture est encore dans la file, arrêter sa recharge = quitter la file
func TestArreterDansLaFile(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	tour(s, 1)

	s.Inbox() <- messages.StopChargeMessage{CarID: 2}
	tour(s, 2)
	if v := s.Snapshot(); v.QueueLength != 0 || v.FreePumps != 0 {
		t.Errorf("file = %d, bornes libres = %d, attendu 0 et 0 (voiture 2 partie, voiture 1 toujours branchée)", v.QueueLength, v.FreePumps)
	}
}

// Une borne libérée par un départ revient à la 1re voiture de la file,
// pas à une voiture qui arrive au même tour
func TestPasDeResquille(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	tour(s, 1)

	s.Inbox() <- messages.StopChargeMessage{CarID: 1}
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 2)
	if s.pumps[0].Car == nil || s.pumps[0].Car.carID != 2 {
		t.Errorf("la borne devrait être à la voiture 2 (1re de la file)")
	}
	if len(s.queue) != 1 || s.queue[0].carID != 3 {
		t.Errorf("la voiture 3 devrait attendre derrière")
	}
}

// Les compteurs du contrat d'Arthur, avec une seule borne :
// la voiture 1 est branchée tout de suite (attente de 0 min),
// la voiture 2 attend que la voiture 1 finisse (36 min),
// la voiture 3 quitte la file : son attente ne compte pas.
func TestCompteurs(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 1)
	s.Inbox() <- messages.LeaveQueueMessage{CarID: 3}
	for tick := 2; tick <= 36; tick++ {
		tour(s, types.SimTime(tick))
	}

	// au tour 36 : la voiture 1 a fini, la voiture 2 vient d'être branchée
	v := s.Snapshot()
	if v.ServedCars != 1 || v.CompletedWaits != 2 || v.TotalWaitingMin != 36 {
		t.Errorf("tour 36 : servies = %d, attentes = %d, total = %d min, attendu 1, 2 et 36",
			v.ServedCars, v.CompletedWaits, v.TotalWaitingMin)
	}

	for tick := 37; tick <= 72; tick++ {
		tour(s, types.SimTime(tick))
	}
	v = s.Snapshot()
	if v.ServedCars != 2 || !presque(v.EnergySoldKWh, 60) || !presque(float64(v.Revenue), 18) {
		t.Errorf("fin : servies = %d, énergie = %.2f kWh, revenu = %.2f €, attendu 2, 60 kWh et 18 €",
			v.ServedCars, v.EnergySoldKWh, float64(v.Revenue))
	}
	// attente moyenne : (0 + 36) / 2 = 18 minutes
	if v.CompletedWaits != 2 || v.TotalWaitingMin != 36 {
		t.Errorf("fin : attentes = %d, total = %d min, attendu 2 et 36", v.CompletedWaits, v.TotalWaitingMin)
	}
}

// Le Snapshot donne la file dans l'ordre et l'état de chaque borne, et ce sont des copies
func TestSnapshotFileEtBornes(t *testing.T) {
	s := NewStation(1, 0, 2, 50, 0.30)
	s.pumps[0].Broken = true
	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 1)

	v := s.Snapshot()
	if v.Status != StationOperational {
		t.Errorf("statut = %q, attendu %q", v.Status, StationOperational)
	}
	if len(v.Queue) != 2 || v.Queue[0] != 2 || v.Queue[1] != 3 {
		t.Errorf("file = %v, attendu [2 3]", v.Queue)
	}
	if len(v.Pumps) != 2 || v.Pumps[0].Status != PumpBroken {
		t.Fatalf("bornes = %+v, attendu la 1re en panne", v.Pumps)
	}
	if p := v.Pumps[1]; p.Status != PumpOccupied || p.CarID != 1 || p.PowerKW != 50 {
		t.Errorf("borne 2 = %+v, attendu occupée par la voiture 1, 50 kW", p)
	}

	// modifier la vue ne doit pas changer la station
	v.Queue[0] = 99
	if s.queue[0].carID != 2 {
		t.Errorf("le Snapshot partage la file avec la station")
	}

	// toutes les bornes en panne : la station est hors service
	s.pumps[1].Broken = true
	if s.Snapshot().Status != StationOutOfService {
		t.Errorf("statut = %q, attendu %q", s.Snapshot().Status, StationOutOfService)
	}
}

// Une borne en panne ne doit pas être utilisée
func TestBorneEnPanne(t *testing.T) {
	s := NewStation(1, 0, 2, 50, 0.30)
	s.pumps[0].Broken = true

	s.Inbox() <- arrivee(1, 10, nil)
	tour(s, 1)
	if s.pumps[0].Car != nil {
		t.Errorf("une voiture a été branchée sur la borne en panne")
	}
	if s.pumps[1].Car == nil || s.pumps[1].Car.carID != 1 {
		t.Errorf("la voiture 1 devrait être sur la borne 2")
	}

	// la 2e voiture doit attendre, même s'il y a "2 bornes"
	s.Inbox() <- arrivee(2, 10, nil)
	tour(s, 2)
	v := s.Snapshot()
	if v.FreePumps != 0 || v.QueueLength != 1 {
		t.Errorf("bornes libres = %d, file = %d, attendu 0 et 1", v.FreePumps, v.QueueLength)
	}
}

// Si toutes les bornes sont en panne, l'attente estimée vaut -1
func TestToutEnPanne(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.pumps[0].Broken = true
	reply := make(chan messages.StationReply, 1)
	s.Inbox() <- arrivee(1, 10, reply)
	tour(s, 1)

	if m, ok := reponses(reply)[0].(messages.QueuePositionMessage); !ok || m.EstimatedWaitTicks != -1 {
		t.Errorf("attendu une attente de -1 quand tout est en panne")
	}
}

// Si la voiture oublie le buffer sur son channel, la station ne doit pas se bloquer
func TestChannelSansBuffer(t *testing.T) {
	s := NewStation(1, 0, 1, 60, 0.30)
	reply := make(chan messages.StationReply) // pas de buffer
	s.Inbox() <- arrivee(1, 1, reply)

	fini := tour(s, 1) // 60 kW pendant 1 minute = 1 kWh, donc fini en 1 tour
	if len(fini) != 1 {
		t.Errorf("la recharge devrait être finie au tour 1")
	}
}

// Un message que la station ne connaît pas est ignoré
func TestMessageInconnu(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.Inbox() <- "bonjour"
	tour(s, 1)
	if s.Snapshot().QueueLength != 0 || s.Snapshot().FreePumps != 1 {
		t.Errorf("le message inconnu n'aurait rien dû changer")
	}
}

// La station dans sa goroutine, avec les channels du moteur et le registre de David
func TestStart(t *testing.T) {
	s := NewStation(1, 0, 4, 50, 0.30)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	tickIn := make(chan types.SimTime)
	doneOut := make(chan struct{})
	go s.Start(ctx, tickIn, doneOut)

	// la voiture passe par StationHandle, comme si elle avait trouvé la station dans le registre
	var h types.StationHandle = s
	reply := make(chan messages.StationReply, 1)
	h.Inbox() <- arrivee(7, 10, reply)

	for tick := 1; tick <= 20; tick++ {
		tickIn <- types.SimTime(tick)
		select {
		case <-doneOut:
		case <-time.After(time.Second):
			t.Fatalf("la station n'a pas répondu au tour %d", tick)
		}

		for _, r := range reponses(reply) {
			if m, ok := r.(messages.ChargeFinishedMessage); ok {
				// 10 kWh à 50 kW = 12 minutes
				if tick != 12 || m.CarID != 7 {
					t.Errorf("voiture %d rechargée au tour %d, attendu voiture 7 au tour 12", m.CarID, tick)
				}
				return
			}
		}
	}
	t.Errorf("la voiture n'a jamais été prévenue")
}

// Péage de congestion (Naor)
func TestPeageCongestion(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetPricing(PricingParams{Policy: PricingCongestion, ValueOfTimeHour: 6})

	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 1)
	if !presque(float64(s.Snapshot().Price), 0.54) {
		t.Errorf("prix avec 2 voitures en file = %.3f, attendu 0,54", float64(s.Snapshot().Price))
	}

	s.Inbox() <- messages.LeaveQueueMessage{CarID: 3}
	tour(s, 2)
	v := s.Snapshot()
	if !presque(float64(v.Price), 0.42) {
		t.Errorf("prix avec 1 voiture en file = %.3f, attendu 0,42", float64(v.Price))
	}

	if !presque(float64(v.Revenue), 0.70) {
		t.Errorf("revenu = %.4f €, attendu 0,70 €", float64(v.Revenue))
	}

	s.Inbox() <- messages.LeaveQueueMessage{CarID: 2}
	tour(s, 3)
	if !presque(float64(s.Snapshot().Price), 0.30) {
		t.Errorf("prix sans file = %.3f, attendu 0,30", float64(s.Snapshot().Price))
	}

	s2 := NewStation(2, 0, 1, 50, 0.30)
	s2.SetPricing(PricingParams{Policy: PricingCongestion, ValueOfTimeHour: 6, MaxPrice: 0.50})
	s2.Inbox() <- arrivee(1, 30, nil)
	s2.Inbox() <- arrivee(2, 30, nil)
	s2.Inbox() <- arrivee(3, 30, nil)
	tour(s2, 1)
	if !presque(float64(s2.Snapshot().Price), 0.50) {
		t.Errorf("prix plafonné = %.3f, attendu 0,50", float64(s2.Snapshot().Price))
	}
}

// Tâtonnement (Walras)
func TestTatonnement(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetPricing(PricingParams{Policy: PricingTatonnement, AdjustSpeed: 0.1, TargetOccupancy: 0.8,
		MinPrice: 0.15, MaxPrice: 0.60})

	tour(s, 1)
	if !presque(float64(s.Snapshot().Price), 0.276) {
		t.Errorf("prix après 1 tour vide = %.4f, attendu 0,276", float64(s.Snapshot().Price))
	}

	s.Inbox() <- arrivee(1, 30, nil)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 2)
	if !presque(float64(s.Snapshot().Price), 0.33672) {
		t.Errorf("prix avec charge 3 = %.5f, attendu 0,33672", float64(s.Snapshot().Price))
	}

	// tant que la station reste chargée, le prix monte à chaque tour jusqu'au plafond
	precedent := s.Snapshot().Price
	for tick := 3; tick <= 6; tick++ {
		tour(s, types.SimTime(tick))
		if p := s.Snapshot().Price; p < precedent {
			t.Errorf("tour %d : le prix baisse (%.4f -> %.4f) alors que la station est chargée", tick, float64(precedent), float64(p))
		}
		precedent = s.Snapshot().Price
	}
	if !presque(float64(s.Snapshot().Price), 0.60) {
		t.Errorf("prix après 6 tours chargés = %.4f, attendu le plafond 0,60", float64(s.Snapshot().Price))
	}

	// tout le monde part : le prix redescend tour après tour jusqu'au minimum
	s.Inbox() <- messages.StopChargeMessage{CarID: 1}
	s.Inbox() <- messages.LeaveQueueMessage{CarID: 2}
	s.Inbox() <- messages.LeaveQueueMessage{CarID: 3}
	for tick := 7; tick <= 40; tick++ {
		tour(s, types.SimTime(tick))
	}
	if !presque(float64(s.Snapshot().Price), 0.15) {
		t.Errorf("prix après 34 tours vides = %.4f, attendu le minimum 0,15", float64(s.Snapshot().Price))
	}
}

//	borne tombe en panne pendant une recharge voiture repasse en file et est prévenue,
//
// la borne est réparée au bout de 5 minutes la voiture est rebranchée et finit sa recharge
func TestPanneEtReparation(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	reply := make(chan messages.StationReply, 2)
	s.Inbox() <- arrivee(1, 10, reply)
	tour(s, 1)
	reponses(reply)

	s.SetFailures(60, 5, rand.New(rand.NewSource(1)))
	tour(s, 2)
	s.failureProb = 0

	v := s.Snapshot()
	if v.Pumps[0].Status != PumpBroken || v.QueueLength != 1 || v.Status != StationOutOfService {
		t.Fatalf("après la panne : borne %q, file %d, station %q, attendu broken, 1 et out_of_service",
			v.Pumps[0].Status, v.QueueLength, v.Status)
	}
	rep := reponses(reply)
	if len(rep) != 1 {
		t.Fatalf("la voiture devrait être prévenue qu'elle est remise en file, reçu %d messages", len(rep))
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 1 || m.EstimatedWaitTicks != 5 {
		t.Errorf("message = %+v, attendu position 1 et 5 tours d'attente (la réparation)", rep[0])
	}

	rebranchee, fin := 0, 0
	for tick := 3; tick <= 30 && fin == 0; tick++ {
		tour(s, types.SimTime(tick))
		for _, r := range reponses(reply) {
			switch m := r.(type) {
			case messages.QueuePositionMessage:
				if m.Position == 0 {
					rebranchee = tick
				}
			case messages.ChargeFinishedMessage:
				fin = tick
				if !presque(m.EnergyGiven, 10) || !presque(float64(m.Cost), 3) {
					t.Errorf("bilan = %+v, attendu 10 kWh et 3 €", m)
				}
			}
		}
	}

	if rebranchee != 7 || fin != 18 {
		t.Errorf("rebranchée au tour %d et finie au tour %d, attendu 7 et 18", rebranchee, fin)
	}

	if v := s.Snapshot(); v.CompletedWaits != 2 || v.TotalWaitingMin != 6 {
		t.Errorf("attentes = %d, total = %d min, attendu 2 et 6", v.CompletedWaits, v.TotalWaitingMin)
	}
}

// Panne de toute la station depuis l'interface : les voitures branchées repassent en tête de file,
// la station ne se répare pas toute seule, et la file repart quand on la répare
func TestPanneDepuisLInterface(t *testing.T) {
	s := NewStation(1, 0, 2, 60, 0.30)
	reply := make(chan messages.StationReply, 4)
	s.Inbox() <- arrivee(1, 30, reply)
	s.Inbox() <- arrivee(2, 30, nil)
	s.Inbox() <- arrivee(3, 30, nil)
	tour(s, 1) // 1 et 2 branchées (1 kWh chacune en 1 min à 60 kW), 3 dans la file
	reponses(reply)

	s.Inbox() <- messages.StationBreakdownMessage{Broken: true}
	tour(s, 2)
	v := s.Snapshot()
	if v.Status != StationOutOfService || v.FreePumps != 0 {
		t.Fatalf("station %q avec %d bornes libres, attendu out_of_service et 0", v.Status, v.FreePumps)
	}
	if len(v.Queue) != 3 || v.Queue[0] != 1 || v.Queue[1] != 2 || v.Queue[2] != 3 {
		t.Errorf("file = %v, attendu [1 2 3] (les voitures branchées passent devant)", v.Queue)
	}
	if s.StationInfo().Available {
		t.Errorf("une station en panne ne doit pas être affichée comme disponible")
	}
	rep := reponses(reply)
	if len(rep) != 1 {
		t.Fatalf("la voiture 1 devrait être prévenue qu'elle est remise en file, reçu %d messages", len(rep))
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 1 || m.EstimatedWaitTicks != -1 {
		t.Errorf("message = %+v, attendu position 1 et -1 (pas de réparation prévue)", rep[0])
	}

	// pas de réparation toute seule, et plus rien n'est vendu
	for tick := 3; tick <= 30; tick++ {
		tour(s, types.SimTime(tick))
	}
	if v := s.Snapshot(); v.Status != StationOutOfService || !presque(v.EnergySoldKWh, 2) {
		t.Errorf("au tour 30 : station %q, %.1f kWh vendus, attendu out_of_service et 2", v.Status, v.EnergySoldKWh)
	}

	s.Inbox() <- messages.StationBreakdownMessage{Broken: false}
	tour(s, 31)
	v = s.Snapshot()
	if v.Status != StationOperational || v.Pumps[0].CarID != 1 || v.Pumps[1].CarID != 2 {
		t.Errorf("après réparation : station %q, bornes %v, attendu operational avec 1 et 2", v.Status, v.Pumps)
	}
	if len(v.Queue) != 1 || v.Queue[0] != 3 {
		t.Errorf("file = %v, attendu [3]", v.Queue)
	}
	if m, ok := reponses(reply)[0].(messages.QueuePositionMessage); !ok || m.Position != 0 {
		t.Errorf("la voiture 1 devrait être prévenue qu'elle est rebranchée")
	}
}

func TestSnapshotPendantLeTour(t *testing.T) {
	s := NewStation(1, 0, 2, 50, 0.30)
	s.SetPricing(PricingParams{Policy: PricingTatonnement, AdjustSpeed: 0.02, TargetOccupancy: 0.8, MinPrice: 0.15})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	tickIn := make(chan types.SimTime)
	doneOut := make(chan struct{})
	go s.Start(ctx, tickIn, doneOut)

	stop := make(chan struct{})
	lecteurFini := make(chan struct{})
	go func() {
		defer close(lecteurFini)
		for {
			select {
			case <-stop:
				return
			default:
				v := s.Snapshot()
				if v.QueueLength != len(v.Queue) {
					t.Errorf("vue incohérente : QueueLength %d, file %v", v.QueueLength, v.Queue)
					return
				}
			}
		}
	}()

	for tick := 1; tick <= 50; tick++ {
		s.Inbox() <- arrivee(types.CarID(tick), 5, nil)
		tickIn <- types.SimTime(tick)
		<-doneOut
	}
	close(stop)
	<-lecteurFini
}

// Réseau électrique saturé : 25 kW pour une borne de 50 kW.
// Au tour 1 le réseau ne sait encore rien (100 %), à partir du tour 2 la borne est à 50 %.
// 10 kWh : 0,83 kWh au tour 1 puis 0,42 kWh par tour -> finie au tour 23.
func TestReseauSature(t *testing.T) {
	g := powergrid.New(powergrid.Params{CapacityKW: 25, NormalPrice: 0.10})
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetGrid(g, 0.20) // prix de base = 0,10 + 0,20 = 0,30
	reply := make(chan messages.StationReply, 2)
	reply2 := make(chan messages.StationReply, 2)

	s.Inbox() <- arrivee(1, 10, reply)
	tour(s, 1)
	reponses(reply)

	// la 2e voiture arrive au tour 2 : il reste 9,17 kWh à 25 kW = 22 minutes
	s.Inbox() <- arrivee(2, 5, reply2)
	tour(s, 2)
	rep := reponses(reply2)
	if len(rep) != 1 {
		t.Fatalf("la 2e voiture devrait recevoir sa position, reçu %d messages", len(rep))
	}
	if m, ok := rep[0].(messages.QueuePositionMessage); !ok || m.Position != 1 || m.EstimatedWaitTicks != 22 {
		t.Errorf("message = %+v, attendu position 1 et 22 tours d'attente (borne à 50 %%)", rep[0])
	}
	if st := g.State(); st.PowerRatio != 0.5 || st.RequestedPowerKW != 50 || !presque(st.UsedPowerKW, 25) {
		t.Errorf("réseau au tour 2 = %+v, attendu part 0,5, 50 kW demandés, 25 kW utilisés", st)
	}

	fin := 0
	for tick := 3; tick <= 40 && fin == 0; tick++ {
		tour(s, types.SimTime(tick))
		for _, r := range reponses(reply) {
			if m, ok := r.(messages.ChargeFinishedMessage); ok {
				fin = tick
				if !presque(m.EnergyGiven, 10) || !presque(float64(m.Cost), 3) {
					t.Errorf("bilan = %+v, attendu 10 kWh et 3 €", m)
				}
			}
		}
	}
	if fin != 23 {
		t.Errorf("recharge finie au tour %d, attendu 23", fin)
	}
	if st := g.State(); !presque(st.TotalEnergyKWh, s.Snapshot().EnergySoldKWh) {
		t.Errorf("énergie fournie par le réseau %.4f kWh, vendue par la station %.4f kWh",
			st.TotalEnergyKWh, s.Snapshot().EnergySoldKWh)
	}
}

// tarifs de test : pointe de 8h à 9h (0,20), normal sinon (0,12), simu qui commence à 8h
func reseau8h() *powergrid.Grid {
	return powergrid.New(powergrid.Params{
		StartHour:   8,
		NormalPrice: 0.12,
		PeakPrice:   0.20,
		PeakHours:   [][2]int{{8, 9}},
	})
}

// Prix fixe avec le réseau : prix de gros + marge, il baisse à 9h (tour 61).
// Chaque minute est payée au prix du moment.
func TestPrixSuitLeReseau(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetGrid(reseau8h(), 0.25)
	if !presque(float64(s.Snapshot().Price), 0.45) {
		t.Fatalf("prix de départ = %.2f, attendu 0,20 + 0,25 = 0,45", float64(s.Snapshot().Price))
	}

	// une voiture qui charge 2 minutes : à 8h59 (tour 60) puis à 9h00 (tour 61)
	reply := make(chan messages.StationReply, 2)
	for tick := 1; tick <= 59; tick++ {
		tour(s, types.SimTime(tick))
	}
	if !presque(float64(s.Snapshot().Price), 0.45) {
		t.Errorf("prix pour 8h59 = %.2f, attendu 0,45", float64(s.Snapshot().Price))
	}
	s.Inbox() <- arrivee(1, 50.0/60*2, reply)
	tour(s, 60)
	if !presque(float64(s.Snapshot().Price), 0.37) {
		t.Errorf("prix pour 9h00 = %.2f, attendu 0,12 + 0,25 = 0,37", float64(s.Snapshot().Price))
	}
	tour(s, 61)
	for _, r := range reponses(reply) {
		if m, ok := r.(messages.ChargeFinishedMessage); ok {
			if want := 50.0 / 60 * (0.45 + 0.37); !presque(float64(m.Cost), want) {
				t.Errorf("coût = %.4f €, attendu %.4f € (une minute à 0,45, une à 0,37)", float64(m.Cost), want)
			}
			return
		}
	}
	t.Errorf("la recharge aurait dû finir au tour 61")
}

// Tâtonnement avec le réseau : le rapport prix / prix de base s'ajuste avec la charge,
// et le prix suit le prix de gros quand il change.
func TestTatonnementAvecReseau(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetPricing(PricingParams{Policy: PricingTatonnement, AdjustSpeed: 0.001, TargetOccupancy: 0.8,
		MinPrice: 0.15, MaxPrice: 0.60})
	s.SetGrid(reseau8h(), 0.25)

	// station vide : charge 0, le rapport est multiplié par 1 - 0,001 x 0,8 à chaque tour
	for tick := 1; tick <= 59; tick++ {
		tour(s, types.SimTime(tick))
	}
	if want := 0.45 * math.Pow(0.9992, 59); !presque(float64(s.Snapshot().Price), want) {
		t.Errorf("prix pour 8h59 = %.5f, attendu %.5f", float64(s.Snapshot().Price), want)
	}
	tour(s, 60)
	if want := 0.37 * math.Pow(0.9992, 60); !presque(float64(s.Snapshot().Price), want) {
		t.Errorf("prix pour 9h00 = %.5f, attendu %.5f (suit le prix de gros)", float64(s.Snapshot().Price), want)
	}
}

// Deux stations dans leurs goroutines sur le même réseau (à lancer avec -race) :
// 50 kW pour deux bornes de 50 kW, chacune a 50 % à partir du tour 2.
func TestDeuxStationsSurLeReseau(t *testing.T) {
	g := powergrid.New(powergrid.Params{CapacityKW: 50, NormalPrice: 0.10})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var stations []*Station
	var ticks []chan types.SimTime
	done := make(chan struct{})
	for id := 1; id <= 2; id++ {
		s := NewStation(types.StationID(id), 0, 1, 50, 0.30)
		s.SetGrid(g, 0.20)
		s.Inbox() <- arrivee(types.CarID(id), 40, nil)
		tickIn := make(chan types.SimTime)
		go s.Start(ctx, tickIn, done)
		stations = append(stations, s)
		ticks = append(ticks, tickIn)
	}

	for tick := 1; tick <= 30; tick++ {
		for _, tickIn := range ticks {
			tickIn <- types.SimTime(tick)
		}
		for range ticks {
			<-done
		}
	}

	want := 50.0/60 + 29*25.0/60 // tour 1 à 100 %, puis 29 tours à 50 %
	for _, s := range stations {
		if e := s.Snapshot().EnergySoldKWh; !presque(e, want) {
			t.Errorf("station %d : %.4f kWh vendus, attendu %.4f", s.ID(), e, want)
		}
	}
	if st := g.State(); st.Tick != 30 || st.PowerRatio != 0.5 || !presque(st.UsedPowerKW, 50) || !presque(st.TotalEnergyKWh, 2*want) {
		t.Errorf("réseau = %+v, attendu tour 30, part 0,5, 50 kW utilisés, %.4f kWh au total", st, 2*want)
	}
}

// Péage de congestion avec le réseau quand la seule borne tombe en panne :
// on garde le dernier péage mais le prix de base suit quand même le prix de gros (9h)
func TestCongestionToutEnPanneAvecReseau(t *testing.T) {
	s := NewStation(1, 0, 1, 50, 0.30)
	s.SetPricing(PricingParams{Policy: PricingCongestion, ValueOfTimeHour: 6})
	s.SetGrid(reseau8h(), 0.25)

	s.Inbox() <- arrivee(1, 100, nil)
	s.Inbox() <- arrivee(2, 100, nil)
	for tick := 1; tick <= 59; tick++ {
		tour(s, types.SimTime(tick))
	}
	// 1 voiture en file : péage 6 x 1 / 50 = 0,12
	if !presque(float64(s.Snapshot().Price), 0.57) {
		t.Fatalf("prix à 8h59 = %.2f, attendu 0,45 + 0,12 = 0,57", float64(s.Snapshot().Price))
	}

	s.SetFailures(60, 100, rand.New(rand.NewSource(1))) // la borne casse au tour 60
	tour(s, 60)
	if !presque(float64(s.Snapshot().Price), 0.49) {
		t.Errorf("prix à 9h00 = %.2f, attendu 0,37 + 0,12 = 0,49", float64(s.Snapshot().Price))
	}
}

// StationInfo dit de quel tour date l'info (pour les voitures et le tableau d'info)
func TestStationInfoTimestamp(t *testing.T) {
	s := NewStation(1, 0, 2, 50, 0.30)
	if ts := s.StationInfo().Timestamp; ts != 0 {
		t.Errorf("avant le premier tour : Timestamp = %d, attendu 0", ts)
	}
	for tick := 1; tick <= 5; tick++ {
		tour(s, types.SimTime(tick))
	}
	if ts := s.StationInfo().Timestamp; ts != 5 {
		t.Errorf("après 5 tours : Timestamp = %d, attendu 5", ts)
	}
}
