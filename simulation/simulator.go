package simulation

import (
	"context"
	"fmt"
	"sort"
	"sync/atomic"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

type agentSlot struct {
	agent      agent.Agent
	tickIn     chan types.SimTime
	doneOut    chan struct{}
	stopCancel context.CancelFunc // utilisé pour RemoveCar
}

// appliquée par la boucle Run entre deux ticks
// le point d'entrée pour muter l'état des agents en cours de simu
// garantit l'absence de data race sans aucun mutex
type Command interface {
	apply(simu *Simu)
}

// moteur de la simulation
// - gère les ticks de simulation
// - liste des agents
// - expose un channel de snapshots lu par le backend d'Arthur et une MapDefinition initiale pour la carte
// - reçoit des commandes de modification via un canal drainé entre ticks
type Simu struct {
	id     string // identifiant l'exécution ex "sim-001"
	carte  environment.Map
	agents []agentSlot

	// Registre des agents
	stationByID map[types.StationID]types.StationHandle
	carByID     map[types.CarID]types.CarHandle
	infoBoard   types.InfoBoardHandle

	// Publication de snapshots vers le backend
	snapshots chan api.SimulationSnapshot

	grid *powergrid.Grid

	// appelé à chaque tick avec le snapshot, pour les mesures
	observer func(api.SimulationSnapshot)

	// commandes externes (SpawnCar / RemoveCar) appliquées entre deux ticks.
	commands chan Command

	// contexte parent des goroutines d'agents, stocké à l'entrée de Run pour que les
	// agents ajoutés (SpawnCar) soient lancés avec un ctx dérivé du même root
	runCtx context.Context

	// compteur pour l'attribution des IDs des voitures spawnées à chaud
	nextCarID types.CarID

	// arêtes coupées en direct, pour les mettre dans le snapshot (clé : plus petit noeud d'abord)
	disabledEdges map[[2]types.NodeID]bool

	// pour que SetTickInterval soit appelé pendant Run sans data race.
	// Délai réel entre deux ticks avec 0 = full speed pour les run dans le terminal
	// En mode serveur HTTP le backend initialise à 100/500 ms pour que le frontend envoie des commandes entre deux ticks
	// Délai réel entre deux ticks, stocké en nanosecondes pour un accès atomique.
	tickIntervalNs atomic.Int64

	// pause depuis l'interface
	paused atomic.Bool
}

// Vérification à la compilation que *Simu implémente types.Registry.
var _ types.Registry = (*Simu)(nil)

// NewSimu crée un simulateur pour la carte donnée
// id : pour que le frontend sache qu'il parle bien à la même simu
func NewSimu(id string, carte environment.Map) *Simu {
	return &Simu{
		id:          id,
		carte:       carte,
		stationByID: make(map[types.StationID]types.StationHandle),
		carByID:     make(map[types.CarID]types.CarHandle),
		snapshots:   make(chan api.SimulationSnapshot),
		// Buffer de 64 commandes en attente sans bloquer
		commands:      make(chan Command, 64),
		nextCarID:     1,
		disabledEdges: make(map[[2]types.NodeID]bool),
	}
}

// Enregistre un agent dans la simulation
// Si l'agent implémente StationHandle ou CarHandle il est indexé dans le registre
func (simu *Simu) RegisterAgent(a agent.Agent) {
	newAgent := agentSlot{
		agent:   a,
		tickIn:  make(chan types.SimTime),
		doneOut: make(chan struct{}),
	}
	simu.agents = append(simu.agents, newAgent)

	// Indexation dans le registre par type assertion
	// Panic volontaire sur ID dupliqué
	if sh, ok := a.(types.StationHandle); ok {
		if _, exists := simu.stationByID[sh.ID()]; exists {
			panic(fmt.Sprintf("RegisterAgent: station ID %d déjà enregistrée", sh.ID()))
		}
		simu.stationByID[sh.ID()] = sh
	}
	if ch, ok := a.(types.CarHandle); ok {
		if _, exists := simu.carByID[ch.ID()]; exists {
			panic(fmt.Sprintf("RegisterAgent: voiture ID %d déjà enregistrée", ch.ID()))
		}
		simu.carByID[ch.ID()] = ch
		// garder le compteur cohérent
		if ch.ID() >= simu.nextCarID {
			simu.nextCarID = ch.ID() + 1
		}
	}
	if ib, ok := a.(types.InfoBoardHandle); ok {
		if simu.infoBoard != nil {
			panic("RegisterAgent: InfoBoard déjà enregistré")
		}
		simu.infoBoard = ib
	}
}

// Registre
func (simu *Simu) StationByID(id types.StationID) types.StationHandle {
	return simu.stationByID[id] // renvoie nil si absent, comportement Go idiomatique
}

func (simu *Simu) AllStations() []types.StationHandle {
	out := make([]types.StationHandle, 0, len(simu.stationByID))
	for _, s := range simu.stationByID {
		out = append(out, s)
	}
	// Tri par ID pour garantir la reproductibilité car les map Go sont non déterministes
	sort.Slice(out, func(i, j int) bool { return out[i].ID() < out[j].ID() })
	return out
}

func (simu *Simu) CarByID(id types.CarID) types.CarHandle {
	return simu.carByID[id]
}

func (simu *Simu) InfoBoard() types.InfoBoardHandle {
	return simu.infoBoard
}

// publication vers le backend

// Snapshots expose le channel de snapshots pour le backend
// Le moteur y publie après chaque tick
func (simu *Simu) Snapshots() <-chan api.SimulationSnapshot {
	return simu.snapshots
}

// SetObserver : f est appelée à la fin de chaque tick
func (simu *Simu) SetObserver(f func(api.SimulationSnapshot)) {
	simu.observer = f
}

// configurer le délai réel entre deux ticks avec 0 = vitesse max
// thread safe
func (simu *Simu) SetTickInterval(d time.Duration) {
	simu.tickIntervalNs.Store(int64(d))
}

// Pour mettre la simu en pause ou la relancer
func (simu *Simu) SetPaused(p bool) {
	simu.paused.Store(p)
}

// indiquer que la simu est en pause
func (simu *Simu) Paused() bool {
	return simu.paused.Load()
}

// branche le réseau électrique
func (simu *Simu) SetPowerGrid(g *powergrid.Grid) {
	simu.grid = g
}

// renvoie la définition de la carte (nœuds + arêtes) au format du contrat
// Appelée une fois par le backend au démarrage et ne change pas pendant l'exécution
func (simu *Simu) MapDefinition() api.MapDefinition {
	return buildMapDefinition(simu.carte)
}

// ajouter une voiture en cours de simu
// la voiture est ajoutée au prochain intervalle entre-tick, le moteur attribue lui-même l'ID et le passe à la factory
// la factory reçoit l'ID, construit la voiture (position, batterie, stratégie, rng propre) et la renvoie
// Renvoie false si la commande n'a pas pu être déposée (file pleine)
func (simu *Simu) SpawnCar(factory func(id types.CarID) agent.Agent) bool {
	return simu.envoyer(&cmdSpawnCar{factory: factory})
}

// retirer la voiture d'ID donné, le ctx de l'agent est annulé pour que sa goroutine se termine proprement
// Renvoie false si la commande n'a pas pu être déposée (file pleine)
func (simu *Simu) RemoveCar(id types.CarID) bool {
	return simu.envoyer(&cmdRemoveCar{id: id})
}

// Couper / rétablir une arête de la carte en cours de simu
// Appliqué entre deux ticks comme SpawnCar
// Renvoie false si la commande n'a pas pu être déposée (file pleine)
func (simu *Simu) ToggleEdge(from, to types.NodeID, disabled bool) bool {
	return simu.envoyer(&cmdToggleEdge{from: from, to: to, disabled: disabled})
}

// pour déposer une commande sans bloquer
func (simu *Simu) envoyer(cmd Command) bool {
	select {
	case simu.commands <- cmd:
		return true
	default:
		fmt.Println("[simu] file de commandes pleine, commande ignorée")
		return false
	}
}

// pour ajouter une voiture en direct entre deux ticks.
type cmdSpawnCar struct {
	factory func(id types.CarID) agent.Agent
}

func (c *cmdSpawnCar) apply(simu *Simu) {
	id := simu.nextCarID
	simu.nextCarID++

	a := c.factory(id)

	// ctx propre à cet agent qui permet de le canceller individuellement avec RemoveCar
	agentCtx, cancel := context.WithCancel(simu.runCtx)

	slot := agentSlot{
		agent:      a,
		tickIn:     make(chan types.SimTime),
		doneOut:    make(chan struct{}),
		stopCancel: cancel,
	}

	simu.agents = append(simu.agents, slot)

	// indexe dans le registre
	if ch, ok := a.(types.CarHandle); ok {
		simu.carByID[ch.ID()] = ch
	}

	go a.Start(agentCtx, slot.tickIn, slot.doneOut)

	fmt.Printf("[simu] voiture ID %d ajoutée à chaud\n", id)
}

// retire une voiture entre deux ticks
type cmdRemoveCar struct {
	id types.CarID
}

func (c *cmdRemoveCar) apply(simu *Simu) {
	// trouve le slot par ID de voiture
	idx := -1
	for i, slot := range simu.agents {
		if ch, ok := slot.agent.(types.CarHandle); ok && ch.ID() == c.id {
			idx = i
			break
		}
	}
	if idx == -1 {
		// ID inconnu
		return
	}

	slot := simu.agents[idx]

	// refuse de retirer une voiture en file ou en charge
	if v, ok := slot.agent.(interface{ Snapshot() car.CarView }); ok {
		statut := carViewToAPI(v.Snapshot()).Status
		if statut == api.CarQueued || statut == api.CarCharging {
			fmt.Printf("[simu] voiture ID %d en file ou en charge, retrait refusé\n", c.id)
			return
		}
	}

	// signale à l'agent qu'il doit s'arrêter via son ctx propre
	if slot.stopCancel != nil {
		slot.stopCancel()
	}

	// retirer du slice et du registre
	simu.agents = append(simu.agents[:idx], simu.agents[idx+1:]...)
	delete(simu.carByID, c.id)

	fmt.Printf("[simu] voiture ID %d retirée à chaud\n", c.id)
}

// couper ou rétablit une arête entre deux ticks
type cmdToggleEdge struct {
	from, to types.NodeID
	disabled bool
}

func (c *cmdToggleEdge) apply(simu *Simu) {
	if !simu.carte.SetEdgeDisabled(c.from, c.to, c.disabled) {
		fmt.Printf("[simu] arête %d-%d introuvable, ignorée\n", c.from, c.to)
		return
	}
	key := [2]types.NodeID{c.from, c.to}
	if c.to < c.from {
		key = [2]types.NodeID{c.to, c.from}
	}
	if c.disabled {
		simu.disabledEdges[key] = true
	} else {
		delete(simu.disabledEdges, key)
	}
	if c.disabled {
		fmt.Printf("[simu] arête %d-%d coupée à chaud\n", c.from, c.to)
	} else {
		fmt.Printf("[simu] arête %d-%d rétablie à chaud\n", c.from, c.to)
	}
}

// consomme toutes les commandes en attente et les applique dans l'ordre
func (simu *Simu) drainCommands() {
	for {
		select {
		case cmd := <-simu.commands:
			cmd.apply(simu)
		default:
			return
		}
	}
}

// Boucle de simulation
func (simu *Simu) Run(ctx context.Context, maxTicks int) {
	simu.runCtx = ctx

	// Création des agents initiaux où chaque agent reçoit un ctx dérivé pour pouvoir être annulé
	fmt.Println("Log: Création des agents")
	for i := range simu.agents {
		agentCtx, cancel := context.WithCancel(ctx)
		simu.agents[i].stopCancel = cancel
		go simu.agents[i].agent.Start(agentCtx, simu.agents[i].tickIn, simu.agents[i].doneOut)
	}

	// Boucle de simulation
	fmt.Println("Log: Démarrage de la boucle principale de la simulation")
	for tick := 1; tick <= maxTicks; tick++ {
		// pause vérifiée au début de chaque tick
		// commandes appliquées pendant la pause pour que le buffer ne se remplisse pas
		for simu.paused.Load() {
			simu.drainCommands()
			select {
			case <-time.After(100 * time.Millisecond):
			case <-ctx.Done():
				fmt.Println("Log: Simulation interrompue par le contexte")
				close(simu.snapshots)
				return
			}
		}

		// traiter les commandes en attente avant le tick
		simu.drainCommands()

		fmt.Printf("Début du tick %d\n", tick)
		now := types.SimTime(tick)

		// envoi du tick
		for _, agt := range simu.agents {
			agt.tickIn <- now
		}

		// attente de la réponse de tout le monde
		for _, agt := range simu.agents {
			<-agt.doneOut
		}

		fmt.Printf("Fin du tick %d\n", tick)
		// publier le snapshot du tick terminé
		snap := simu.buildSnapshot(int64(tick), api.StatusRunning)
		if simu.observer != nil {
			simu.observer(snap)
		}
		simu.publishSnapshot(snap)

		// pause réelle entre deux ticks en mode live s'il reste un tick à faire
		if interval := time.Duration(simu.tickIntervalNs.Load()); interval > 0 && tick < maxTicks {
			select {
			case <-time.After(interval):
			case <-ctx.Done():
				fmt.Println("Log: Simulation interrompue par le contexte")
				close(simu.snapshots)
				return
			}
		}
	}

	// dernier snapshot avec status completed
	final := simu.buildSnapshot(int64(maxTicks), api.StatusCompleted)
	simu.publishSnapshot(final)
	fmt.Println("Log: Simulation terminée, snapshot final publié")
	close(simu.snapshots)
}

// conversion contrat API

// convertit la carte en api.MapDefinition
// comme demandé par Arthur, les IDs deviennent des chaînes
func buildMapDefinition(carte environment.Map) api.MapDefinition {
	nodes := make([]api.MapNode, 0, carte.NodeCount())
	for _, n := range carte.AllNodes() {
		pos := n.Position()
		nodes = append(nodes, api.MapNode{
			ID: fmt.Sprintf("node-%d", n.ID()),
			X:  pos.X,
			Y:  pos.Y,
		})
	}

	allEdges := carte.AllEdges()
	edges := make([]api.MapEdge, 0, len(allEdges))
	for i, e := range allEdges {
		edges = append(edges, api.MapEdge{
			ID:         fmt.Sprintf("edge-%d", i),
			FromNodeID: fmt.Sprintf("node-%d", e.From()),
			ToNodeID:   fmt.Sprintf("node-%d", e.To()),
			LengthKm:   e.Length() / 1000, // e.Length() donne des mètres
			Directed:   false,
		})
	}

	return api.MapDefinition{
		Version: "v1",
		Nodes:   nodes,
		Edges:   edges,
	}
}
