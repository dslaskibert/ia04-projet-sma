package car

import (
	"math/rand"
	"sync"

	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// what the car can do in the turn
type ActionType string
type CarState string

const (
	StateInRoute            CarState = "IN_ROUTE"
	StateToStation          CarState = "TO_STATION"
	StateAtStation          CarState = "AT_STATION"
	StateInLine             CarState = "IN_LINE"
	StateCharging           CarState = "CHARGING"
	StateArrivedDestination CarState = "ARRIVED_DESTINATION"
	StateBrokenDown         CarState = "BROKEN_DOWN"
)

type CarPerception struct {
	CurrentTick  types.SimTime
	NodePosition types.NodeID
	BatteryLevel float64
	StationInfos []StationInfoView
}

type StationInfoView struct {
	StationID   types.StationID
	NodeID      types.NodeID
	QueueLength int
	Price       types.Price
	Available   bool
}

const (
	ActionMove        ActionType = "MOVE"
	ActionGoToStation ActionType = "GO_TO_STATION"
	ActionEnterQueue  ActionType = "ENTER_QUEUE"
	ActionLeaveQueue  ActionType = "LEAVE_QUEUE"
	ActionCharge      ActionType = "CHARGE"
	ActionStopCharge  ActionType = "STOP_CHARGE"
)

// what will be send to the environment
type CarAction struct {
	CarID      types.CarID
	Type       ActionType
	TargetNode types.NodeID // Target node ID on the map
}

type Car struct {
	mu sync.RWMutex

	id          types.CarID
	originNode  types.NodeID
	destNode    types.NodeID
	currentNode types.NodeID
	path        []types.NodeID

	batteryLevel     float64
	maxBattery       float64
	consumption      float64
	batteryThreshold float64
	speedKmH         float64 // velocity in km/h (0 = 1 node per tick)
	edgeProgressM    float64 // distance already covered on the current ridge (in meters)

	state           CarState
	targetStationID types.StationID

	strategy CarStrategy

	travelTimeMin   int     // minutes runing
	waitingTimeMin  int     // minutes in the line
	chargingTimeMin int     // minutes charging
	distanceKm      float64 // total range in km
	stationChanges  int     // changes of target stations

	Map       environment.Map
	Rng       *rand.Rand
	registry  types.Registry
	replyChan chan messages.StationReply
}

type CarView struct {
	ID               types.CarID
	OriginNode       types.NodeID
	CurrentNode      types.NodeID
	DestNode         types.NodeID
	Route            []types.NodeID
	BatteryLevel     float64
	BatteryKWh       float64
	MaxBattery       float64
	State            CarState
	TargetStationID  types.StationID
	CurrentStationID types.StationID
	Strategy         string

	TravelTimeMin   int
	WaitingTimeMin  int
	ChargingTimeMin int
	DistanceKm      float64
	StationChanges  int
}

func (c *Car) Snapshot() CarView {
	c.mu.RLock()
	defer c.mu.RUnlock()

	route := make([]types.NodeID, len(c.path))
	copy(route, c.path)

	var currentStationID types.StationID
	if c.state == StateAtStation || c.state == StateInLine || c.state == StateCharging {
		currentStationID = c.targetStationID
	}

	return CarView{
		ID:               c.id,
		OriginNode:       c.originNode,
		CurrentNode:      c.currentNode,
		DestNode:         c.destNode,
		Route:            route,
		BatteryLevel:     c.batteryLevel,
		BatteryKWh:       c.batteryLevel * c.maxBattery,
		MaxBattery:       c.maxBattery,
		State:            c.state,
		TargetStationID:  c.targetStationID,
		CurrentStationID: currentStationID,
		Strategy:         string(c.strategy),
		TravelTimeMin:    c.travelTimeMin,
		WaitingTimeMin:   c.waitingTimeMin,
		ChargingTimeMin:  c.chargingTimeMin,
		DistanceKm:       c.distanceKm,
		StationChanges:   c.stationChanges,
	}
}

func NewCar(id types.CarID, orig, dest types.NodeID, battery, maxBattery, consumption, batteryThreshold float64, envMap environment.Map, rng *rand.Rand) *Car {
	return &Car{
		id:               id,
		originNode:       orig,
		destNode:         dest,
		currentNode:      orig,
		batteryLevel:     battery,
		maxBattery:       maxBattery,
		consumption:      consumption,
		batteryThreshold: batteryThreshold,
		state:            StateInRoute,
		strategy:         StrategyNearest,
		Map:              envMap,
		Rng:              rng,
		replyChan:        make(chan messages.StationReply, 10),
	}
}

func (c *Car) SetSpeed(speedKmH float64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.speedKmH = speedKmH
}

// Step builds the current perception, triggers decision making and returns the chosen action
func (c *Car) Step(now types.SimTime) CarAction {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.receiveReplies()

	switch c.state {
	case StateInLine:
		c.waitingTimeMin++
	case StateCharging:
		c.chargingTimeMin++
	}

	percept := CarPerception{
		CurrentTick:  now,
		NodePosition: c.currentNode,
		BatteryLevel: c.batteryLevel,
		StationInfos: c.perceiveStations(),
	}

	action := c.Decide(percept)

	if action.Type == ActionMove || action.Type == ActionGoToStation {
		c.moveNextNode()
	}

	return action
}

func (c *Car) moveNextNode() {
	if c.Map == nil || len(c.path) < 2 {
		return
	}

	if c.speedKmH <= 0 {
		nextNode := c.path[1]
		var dist float64
		var edgeFound bool
		for _, edge := range c.Map.Edges(c.currentNode) {
			if edge.To() == nextNode {
				dist = edge.Length()
				edgeFound = true
				break
			}
		}
		if !edgeFound {
			c.path = nil // arête coupée donc force un recalcul de route au prochain tick
			return
		}
		c.advanceFullEdge(nextNode, dist)
		c.travelTimeMin++
		return
	}

	remainingM := c.speedKmH * 1000.0 / 60.0
	moved := false

	for len(c.path) >= 2 && remainingM > 0 {
		nextNode := c.path[1]
		var dist float64
		var edgeFound bool
		for _, edge := range c.Map.Edges(c.currentNode) {
			if edge.To() == nextNode {
				dist = edge.Length()
				edgeFound = true
				break
			}
		}
		if !edgeFound {
			c.path = nil // arête coupée donc force un recalcul de route au prochain tick
			break
		}

		neededM := dist - c.edgeProgressM
		if remainingM < neededM {
			// We advance partially along the current edge and save the progress for the next tick
			c.edgeProgressM += remainingM
			c.distanceKm += remainingM / 1000.0
			c.batteryLevel -= (remainingM * c.consumption) / (c.maxBattery * 1000.0)
			moved = true
			remainingM = 0

			if c.batteryLevel <= 0 {
				c.batteryLevel = 0
				c.state = StateBrokenDown
			}
			break
		}

		// We reach nextNode and keep the rest of the budget for the next edge		remainingM -= neededM
		remainingM -= neededM
		c.edgeProgressM = 0
		c.advanceFullEdge(nextNode, neededM)
		moved = true

		if c.state == StateAtStation || c.state == StateArrivedDestination || c.state == StateBrokenDown {
			break
		}
	}

	if moved {
		c.travelTimeMin++
	}
}

func (c *Car) advanceFullEdge(nextNode types.NodeID, distM float64) {
	c.currentNode = nextNode
	c.path = c.path[1:]

	c.distanceKm += distM / 1000.0
	c.batteryLevel -= (distM * c.consumption) / (c.maxBattery * 1000.0)

	if c.state == StateToStation && len(c.path) == 1 {
		c.state = StateAtStation
		c.path = nil
		c.edgeProgressM = 0
	} else if c.state == StateInRoute && c.currentNode == c.destNode {
		c.state = StateArrivedDestination
		c.path = nil
		c.edgeProgressM = 0
	}

	if c.batteryLevel <= 0 {
		c.batteryLevel = 0
		if c.state != StateAtStation {
			c.state = StateBrokenDown
		}
	}
}

// perceiveStations interroge l'InfoBoard si enregistré, sinon fallback direct sur les stations.
func (c *Car) perceiveStations() []StationInfoView {
	if c.Map == nil {
		return nil
	}

	if c.registry != nil {
		if ib := c.registry.InfoBoard(); ib != nil {
			if infos := ib.StationInfos(); len(infos) > 0 {
				views := make([]StationInfoView, 0, len(infos))
				for _, info := range infos {
					views = append(views, StationInfoView{
						StationID:   info.StationID,
						NodeID:      info.NodeID,
						QueueLength: info.QueueLength,
						Price:       info.Price,
						Available:   info.Available,
					})
				}
				return views
			}
		}
	}

	stationNodes := c.Map.Stations()
	views := make([]StationInfoView, 0, len(stationNodes))

	for idx, nodeID := range stationNodes {
		stID := types.StationID(idx + 1)
		queueLen := 0
		var price types.Price = 0
		available := true

		if c.registry != nil {
			if handle := c.registry.StationByID(stID); handle != nil {
				if provider, ok := handle.(types.StationInfoProvider); ok {
					info := provider.StationInfo()
					queueLen = info.QueueLength
					price = info.Price
					available = info.Available
				}
			}
		}

		views = append(views, StationInfoView{
			StationID:   stID,
			NodeID:      nodeID,
			QueueLength: queueLen,
			Price:       price,
			Available:   available,
		})
	}

	return views
}

func (c *Car) Range() float64 {
	if c.consumption <= 0 {
		return 0
	}
	return (c.batteryLevel * c.maxBattery / c.consumption) * 1000
}

// Decide determines the next action based on current state and perception
func (c *Car) Decide(percept CarPerception) CarAction {
	var queueLength int

	for _, station := range percept.StationInfos {
		if station.StationID == c.targetStationID {
			queueLength = station.QueueLength
			break
		}
	}
	switch c.state {
	case StateInRoute:
		if c.currentNode == c.destNode {
			c.state = StateArrivedDestination
			c.path = nil
			return CarAction{
				CarID:      c.id,
				Type:       ActionType("NONE"),
				TargetNode: c.destNode,
			}
		}
		pathDest, distDest, err := c.Map.ShortestPath(c.currentNode, c.destNode)
		if err != nil {
			if !c.pickReachableDestination() {
				return CarAction{CarID: c.id, Type: ActionType("NONE"), TargetNode: c.currentNode}
			}
			pathDest, distDest, err = c.Map.ShortestPath(c.currentNode, c.destNode)
			if err != nil {
				return CarAction{CarID: c.id, Type: ActionType("NONE"), TargetNode: c.currentNode}
			}
		}
		if c.batteryLevel < c.batteryThreshold || distDest > c.Range() && c.batteryLevel < 0.99 {
			bestStation, bestStationNode, bestPath := c.chooseStation(percept.StationInfos)
			if bestStation != 0 {
				if c.targetStationID != 0 && c.targetStationID != bestStation {
					c.stationChanges++
				}
				c.targetStationID = bestStation
				c.state = StateToStation
				c.path = bestPath
				return CarAction{
					CarID:      c.id,
					Type:       ActionGoToStation,
					TargetNode: bestStationNode,
				}
			}
		}
		if len(c.path) < 2 {
			c.path = pathDest
		}
		return CarAction{
			CarID:      c.id,
			Type:       ActionMove,
			TargetNode: c.destNode,
		}

	case StateToStation:
		// Find station node if known, otherwise 0
		var stationNode types.NodeID
		for _, info := range percept.StationInfos {
			if info.StationID == c.targetStationID {
				stationNode = info.NodeID
				break
			}
		}

		if c.currentNode == stationNode {
			c.state = StateAtStation
			c.path = nil
			return CarAction{
				CarID:      c.id,
				Type:       ActionType("NONE"),
				TargetNode: stationNode,
			}
		}

		if len(c.path) < 2 {
			if path, _, err := c.Map.ShortestPath(c.currentNode, stationNode); err == nil {
				c.path = path
			} else {
				c.state = StateInRoute
				c.targetStationID = 0
				c.path = nil
				return CarAction{CarID: c.id, Type: ActionType("NONE"), TargetNode: c.currentNode}
			}
		}

		return CarAction{
			CarID:      c.id,
			Type:       ActionGoToStation,
			TargetNode: stationNode,
		}

	case StateArrivedDestination:
		if !c.pickReachableDestination() {
			return CarAction{
				CarID:      c.id,
				Type:       ActionType("NONE"),
				TargetNode: c.currentNode,
			}
		}
		c.state = StateInRoute
		return CarAction{
			CarID:      c.id,
			Type:       ActionMove,
			TargetNode: c.destNode,
		}

	case StateAtStation:
		if c.registry != nil {
			if st := c.registry.StationByID(c.targetStationID); st != nil {
				c.reportStationToBoard(percept.CurrentTick, st)
				st.Inbox() <- messages.ArriveMessage{
					CarID:     c.id,
					NeededKWh: (1.0 - c.batteryLevel) * c.maxBattery,
					ReplyChan: c.replyChan,
				}
				c.state = StateInLine
				return CarAction{
					CarID:      c.id,
					Type:       ActionEnterQueue,
					TargetNode: 0,
				}
			}
		}

		if queueLength > 0 {
			c.state = StateInLine
			return CarAction{
				CarID:      c.id,
				Type:       ActionEnterQueue,
				TargetNode: 0,
			}
		}
		c.state = StateCharging
		return CarAction{
			CarID:      c.id,
			Type:       ActionCharge,
			TargetNode: 0,
		}

	case StateInLine:
		if queueLength == 0 {
			c.state = StateCharging
			return CarAction{
				CarID:      c.id,
				Type:       ActionCharge,
				TargetNode: 0,
			}
		}
		return CarAction{
			CarID:      c.id,
			Type:       ActionEnterQueue,
			TargetNode: 0,
		}

	case StateCharging:
		if c.registry != nil {
			return CarAction{
				CarID:      c.id,
				Type:       ActionCharge,
				TargetNode: 0,
			}
		}
		if c.batteryLevel >= 1.0 {
			c.state = StateInRoute
			return CarAction{
				CarID:      c.id,
				Type:       ActionStopCharge,
				TargetNode: 0,
			}
		}
		return CarAction{
			CarID:      c.id,
			Type:       ActionCharge,
			TargetNode: 0,
		}

	case StateBrokenDown:
		return CarAction{
			CarID:      c.id,
			Type:       ActionType("NONE"),
			TargetNode: 0,
		}

	default:
		return CarAction{
			CarID:      c.id,
			Type:       ActionType("NONE"),
			TargetNode: 0,
		}
	}
}

func (c *Car) receiveReplies() {
	if c.replyChan == nil {
		return
	}
	for {
		select {
		case rep := <-c.replyChan:
			switch m := rep.(type) {
			case messages.QueuePositionMessage:
				if m.Position == 0 {
					c.state = StateCharging
				} else if c.state == StateCharging {
					c.state = StateInLine
				}
			case messages.ChargeFinishedMessage:
				c.batteryLevel += m.EnergyGiven / c.maxBattery
				if c.batteryLevel > 1.0 {
					c.batteryLevel = 1.0
				}
				c.state = StateInRoute
				c.path = nil
				if c.Map != nil {
					if path, _, err := c.Map.ShortestPath(c.currentNode, c.destNode); err == nil {
						c.path = path
					} else {
						c.pickReachableDestination()
					}
				}
				c.targetStationID = 0
			}
		default:
			return
		}
	}
}

// pulls a new destination reachable from currentNode
func (c *Car) pickReachableDestination() bool {
	if c.Map == nil || c.Rng == nil {
		return false
	}
	const maxAttempts = 20
	for range maxAttempts {
		_, candidate := c.Map.RandomOriginDestination(c.Rng)
		if candidate == c.currentNode {
			continue
		}
		if path, _, err := c.Map.ShortestPath(c.currentNode, candidate); err == nil && len(path) >= 2 {
			c.originNode = c.currentNode
			c.destNode = candidate
			c.path = path
			return true
		}
	}
	c.path = nil
	return false
}

// reportStationToBoard remonte au tableau d'info l'état observé sur place (utilisé en mode relayé).
func (c *Car) reportStationToBoard(now types.SimTime, st types.StationHandle) {
	if c.registry == nil || st == nil {
		return
	}
	ib := c.registry.InfoBoard()
	if ib == nil {
		return
	}
	provider, ok := st.(types.StationInfoProvider)
	if !ok {
		return
	}
	info := provider.StationInfo()
	rep := messages.StationReportMessage{
		ReporterCarID: c.id,
		StationID:     info.StationID,
		NodeID:        info.NodeID,
		Price:         info.Price,
		QueueLength:   info.QueueLength,
		FreePumps:     info.FreePumps,
		NbPumps:       info.NbPumps,
		Available:     info.Available,
		ObservedAt:    now,
	}
	select {
	case ib.Inbox() <- rep:
	default:
	}
}
