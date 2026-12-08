package simulation

import (
	"context"
	"fmt"
	"sort"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

type agentSlot struct {
	agent   agent.Agent
	tickIn  chan types.SimTime
	doneOut chan struct{}
}

// moteur de la simulation
// - gère les ticks de simulation
// - liste des agents
// - expose un channel de snapshots lu par le backend d'Arthur et une MapDefinition initiale pour la carte
type Simu struct {
	id     string // identifiant l'exécution ex "sim-001"
	carte  environment.Map
	agents []agentSlot

	// Registre des agents
	stationByID map[types.StationID]types.StationHandle
	carByID     map[types.CarID]types.CarHandle
	infoBoard   types.InfoBoardHandle

	// Publication de snapshots : channel bufferisé de taille 1 qui "garde le plus récent"
	// pour que l'interface ait l'état le plus récent
	snapshots chan api.SimulationSnapshot

	grid *powergrid.Grid

	// appelé à chaque tick avec le snapshot, pour les mesures (le channel peut sauter des ticks)
	observer func(api.SimulationSnapshot)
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
		snapshots:   make(chan api.SimulationSnapshot, 1),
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
// Le moteur y publie après chaque tick en écrasant le précédent
func (simu *Simu) Snapshots() <-chan api.SimulationSnapshot {
	return simu.snapshots
}

// SetObserver : f est appelée à la fin de chaque tick
func (simu *Simu) SetObserver(f func(api.SimulationSnapshot)) {
	simu.observer = f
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

// Boucle de simulation
func (simu *Simu) Run(ctx context.Context, maxTicks int) {
	// Création des agents
	fmt.Println("Log: Création des agents")
	for _, agt := range simu.agents {
		go agt.agent.Start(ctx, agt.tickIn, agt.doneOut)
	}

	// Boucle de simulation
	fmt.Println("Log: Démarrage de la boucle principale de la simulation")
	for tick := 1; tick <= maxTicks; tick++ {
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
