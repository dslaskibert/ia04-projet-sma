package car

import (
	"context"
	"fmt"
	"math/rand"
	"sync"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

func TestCar(t *testing.T) {
	fmt.Println("\n================================================================================")
	fmt.Println("                   CAR AGENT COMPREHENSIVE TEST SUITE                           ")
	fmt.Println("================================================================================")

	rng := rand.New(rand.NewSource(42))

	// Create 5x5 GridMap with 100m edges and station at node (2,2) -> ID 12
	gridMap := gridmap.NewGridMap(5, 5, 100.0, [][2]int{{2, 2}})
	orig, dest := gridMap.RandomOriginDestination(rng)

	fmt.Printf("[INIT] GridMap created: 5x5 grid (25 nodes, 100m edges)\n")
	fmt.Printf("[INIT] Charging station configured at node 12 (position (2,2))\n")
	fmt.Printf("[INIT] RandomOriginDestination called -> Origin Node: %d, Destination Node: %d\n", orig, dest)

	car := NewCar(1, orig, dest, 0.8, 100.0, 0.2, 0.25, gridMap, rng)
	fmt.Printf("[INIT] Car created -> ID: %d, Origin: %d, Destination: %d, Battery: %.1f%%, Autonomy Range: %.1fm\n",
		car.id, car.originNode, car.destNode, car.batteryLevel*100, car.Range())
	fmt.Println("--------------------------------------------------------------------------------")

	// Subtest 1: Agent interface check
	t.Run("Agent_Interface", func(t *testing.T) {
		fmt.Printf("\n[SUBTEST 1: AGENT INTERFACE]\n")
		fmt.Printf("  -> Calling car.Name(): '%s'\n", car.Name())
		fmt.Printf("  -> Calling car.Type(): '%s'\n", car.Type())

		if car.Name() != "car-1" {
			t.Errorf("expected Name() = car-1, got %s", car.Name())
		}
		if car.Type() != types.AgentTypeCar {
			t.Errorf("expected Type() = %s, got %s", types.AgentTypeCar, car.Type())
		}
		fmt.Printf("  -> Result: PASS (Interface Agent correctly implemented)\n")
	})

	// Subtest 2: Simulation tick lifecycle
	t.Run("Simulation_Lifecycle", func(t *testing.T) {
		fmt.Printf("\n[SUBTEST 2: SIMULATION LIFECYCLE (TICKS & CHANNELS)]\n")
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		tickIn := make(chan types.SimTime)
		doneOut := make(chan struct{})

		fmt.Printf("  -> Spawning goroutine: go car.Start(ctx, tickIn, doneOut)\n")
		go car.Start(ctx, tickIn, doneOut)

		for tick := 1; tick <= 3; tick++ {
			fmt.Printf("  -> Simulator sends tick %d through tickIn...\n", tick)
			tickIn <- types.SimTime(tick)
			select {
			case <-doneOut:
				fmt.Printf("  -> Simulator received acknowledgment from doneOut for tick %d\n", tick)
			case <-time.After(500 * time.Millisecond):
				t.Fatalf("timeout waiting for doneOut at tick %d", tick)
			}
		}
		fmt.Printf("  -> Result: PASS (Goroutine handled all ticks synchronously)\n")
	})

	// Subtest 3: Decisions with Dijkstra path calculations
	t.Run("Decisions_With_GridMap", func(t *testing.T) {
		fmt.Printf("\n[SUBTEST 3: DECISION ENGINE (STATE MACHINE & DIJKSTRA CALLS)]\n")

		// Scenario A: Normal travel with high battery
		fmt.Println("\n  [SCENARIO A: Normal travel in route with 80% battery]")
		path, dist, err := gridMap.ShortestPath(car.currentNode, car.destNode)
		fmt.Printf("  -> Dijkstra call: ShortestPath(CurrentNode=%d, DestNode=%d)\n", car.currentNode, car.destNode)
		fmt.Printf("     Path: %v, Total Distance: %.1fm, Error: %v\n", path, dist, err)
		fmt.Printf("  -> Car checks battery range: Range(80%%) = %.1fm (Distance needed = %.1fm)\n", car.Range(), dist)

		percept := CarPerception{
			CurrentTick:  1,
			NodePosition: car.currentNode,
			BatteryLevel: 0.8,
			StationInfos: []StationInfoView{
				{StationID: 101, NodeID: 12, QueueLength: 1, Available: true},
			},
		}
		fmt.Printf("  -> Calling car.Decide(perception)...\n")
		action := car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, TargetNode = %d, State = %s\n", action.Type, action.TargetNode, car.state)
		if action.Type != ActionMove || car.state != StateInRoute || action.TargetNode != car.destNode {
			t.Errorf("expected ActionMove towards DestNode=%d in StateInRoute, got action=%s target=%d state=%s",
				car.destNode, action.Type, action.TargetNode, car.state)
		}

		// Scenario B: Low battery (< 25%) -> Finds nearest station using Dijkstra
		fmt.Println("\n  [SCENARIO B: Battery drops to 15% (< 25% threshold) - Rerouting to station]")
		car.batteryLevel = 0.15
		percept.BatteryLevel = 0.15
		pathSt, distSt, errSt := gridMap.ShortestPath(car.currentNode, 12)
		fmt.Printf("  -> Dijkstra call: ShortestPath(CurrentNode=%d, StationNode=12)\n", car.currentNode)
		fmt.Printf("     Path to Station: %v, Distance to Station: %.1fm, Error: %v\n", pathSt, distSt, errSt)

		fmt.Printf("  -> Calling car.Decide(perception)...\n")
		action = car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, TargetNode = %d, State = %s\n", action.Type, action.TargetNode, car.state)
		if action.Type != ActionGoToStation || car.state != StateToStation || action.TargetNode != 12 {
			t.Errorf("expected ActionGoToStation to station node 12, got action=%s target=%d", action.Type, action.TargetNode)
		}

		// Scenario C: Arrived at station with queue
		fmt.Println("\n  [SCENARIO C: Car arrives at Station 101, perception reveals QueueLength = 1]")
		car.state = StateAtStation
		fmt.Printf("  -> Calling car.Decide(perception)...\n")
		action = car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, TargetNode = %d, New State = %s\n", action.Type, action.TargetNode, car.state)
		if action.Type != ActionEnterQueue || car.state != StateInLine || action.TargetNode != 0 {
			t.Errorf("expected ActionEnterQueue with TargetNode=0 in StateInLine, got action=%s target=%d state=%s", action.Type, action.TargetNode, car.state)
		}

		// Scenario D: Queue is cleared
		fmt.Println("\n  [SCENARIO D: Car in line, perception reveals QueueLength = 0 (free charger)]")
		percept.StationInfos[0].QueueLength = 0
		fmt.Printf("  -> Calling car.Decide(perception)...\n")
		action = car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, TargetNode = %d, New State = %s\n", action.Type, action.TargetNode, car.state)
		if action.Type != ActionCharge || car.state != StateCharging || action.TargetNode != 0 {
			t.Errorf("expected ActionCharge with TargetNode=0 in StateCharging, got action=%s target=%d state=%s", action.Type, action.TargetNode, car.state)
		}

		// Scenario E: Fully charged (100%)
		fmt.Println("\n  [SCENARIO E: Battery level reaches 100% (1.0)]")
		car.batteryLevel = 1.0
		percept.BatteryLevel = 1.0
		fmt.Printf("  -> Calling car.Decide(perception)...\n")
		action = car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, TargetNode = %d, New State = %s\n", action.Type, action.TargetNode, car.state)
		if action.Type != ActionStopCharge || car.state != StateInRoute || action.TargetNode != 0 {
			t.Errorf("expected ActionStopCharge with TargetNode=0 in StateInRoute, got action=%s target=%d state=%s", action.Type, action.TargetNode, car.state)
		}

		// Scenario F: Destination reached -> draws new destination on the map
		fmt.Println("\n  [SCENARIO F: Car reaches Destination -> draws new random destination]")
		previousDest := car.destNode
		car.state = StateArrivedDestination
		fmt.Printf("  -> Previous Destination Node: %d\n", previousDest)
		fmt.Printf("  -> Calling car.Decide(perception) (which invokes gridMap.RandomOriginDestination)...\n")
		action = car.Decide(percept)
		fmt.Printf("  -> Decision Result: ActionType = %s, New Destination Node = %d, New State = %s\n",
			action.Type, car.destNode, car.state)
		if action.Type != ActionMove || car.state != StateInRoute || action.TargetNode != car.destNode {
			t.Errorf("expected ActionMove towards new DestNode=%d in StateInRoute, got action=%s target=%d state=%s",
				car.destNode, action.Type, action.TargetNode, car.state)
		}
		fmt.Println("--------------------------------------------------------------------------------")

		// Subtest 4: Snapshot
		t.Run("Snapshot", func(t *testing.T) {
			snap := car.Snapshot()

			fmt.Printf("\n[SUBTEST 4: SNAPSHOT]\n")
			fmt.Printf("	-> Snapshot captured: %+v\n", snap)

			if snap.ID != car.id {
				t.Errorf("expected ID %d, got %d", car.id, snap.ID)
			}
			if snap.BatteryLevel != car.batteryLevel {
				t.Errorf("expected BatteryLevel %f, got %f", snap.BatteryLevel, car.batteryLevel)
			}
			if snap.MaxBattery != car.maxBattery {
				t.Errorf("expected MaxBattery %f, got %f", snap.MaxBattery, car.maxBattery)
			}
			if snap.CurrentNode != car.currentNode {
				t.Errorf("expected CurrentNode %d, got %d", snap.CurrentNode, car.currentNode)
			}
			if snap.DestNode != car.destNode {
				t.Errorf("expected DestNode %d, got %d", snap.DestNode, car.destNode)
			}
			if snap.State != car.state {
				t.Errorf("expected State %s, got %s", snap.State, car.state)
			}
			if snap.TargetStationID != car.targetStationID {
				t.Errorf("expected TargetStationID %d, got %d", snap.TargetStationID, car.targetStationID)
			}
			fmt.Printf("	-> Result: PASS\n")
		})

		// Subtest 5: Step Movement & Battery Consumption
		t.Run("Step_Movement_And_Battery", func(t *testing.T) {
			fmt.Printf("\n[SUBTEST 5: STEP MOVEMENT & BATTERY CONSUMPTION]\n")
			// Configure a test car with known start node 0 and destination 2
			testCar := NewCar(99, 0, 2, 1.0, 100.0, 0.2, 0.25, gridMap, rng)
			initialBattery := testCar.batteryLevel
			initialNode := testCar.currentNode
			fmt.Printf("  -> Initial State: Node=%d, Battery=%.1f%%\n", initialNode, initialBattery*100)

			// Tick 1: Car should plan path [0, 1, 2] and move to node 1
			action1 := testCar.Step(1)
			fmt.Printf("  -> Step 1 Result: Action=%s, New Node=%d, Battery=%.1f%%\n", action1.Type, testCar.currentNode, testCar.batteryLevel*100)

			if testCar.currentNode != 1 {
				t.Errorf("expected currentNode = 1 after step 1, got %d", testCar.currentNode)
			}
			if testCar.batteryLevel >= initialBattery {
				t.Errorf("expected battery to decrease after movement, got %f", testCar.batteryLevel)
			}

			// Tick 2: Car should move from node 1 to node 2 (destination reached)
			action2 := testCar.Step(2)
			fmt.Printf("  -> Step 2 Result: Action=%s, New Node=%d, Battery=%.1f%%, State=%s\n",
				action2.Type, testCar.currentNode, testCar.batteryLevel*100, testCar.state)

			if testCar.currentNode != 2 {
				t.Errorf("expected currentNode = 2 after step 2, got %d", testCar.currentNode)
			}
			if testCar.state != StateArrivedDestination {
				t.Errorf("expected StateArrivedDestination upon reaching node 2, got %s", testCar.state)
			}

			fmt.Printf("  -> Result: PASS (Movement along path and battery consumption verified)\n")
		})

	})
	fmt.Println("================================================================================")
}
func TestCarBatteryThreshold(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	gm := gridmap.NewGridMap(5, 5, 100.0, [][2]int{{2, 2}})

	c := NewCar(1, 0, 4, 0.35, 100.0, 0.2, 0.40, gm, rng)
	action := c.Step(1)
	if action.Type != ActionGoToStation {
		t.Errorf("expected ActionGoToStation when battery (0.35) < threshold (0.40), got %s", action.Type)
	}
}

func TestCarKeepsDestNodeAfterChargeWithoutLivelock(t *testing.T) {
	rng := rand.New(rand.NewSource(2))
	gm := gridmap.NewGridMap(5, 5, 100.0, [][2]int{{2, 2}})

	c := NewCar(1, 12, 24, 0.1, 1.0, 5.0, 0.25, gm, rng)
	c.state = StateCharging
	c.targetStationID = 1

	c.replyChan <- messages.ChargeFinishedMessage{CarID: 1, EnergyGiven: 0.9}
	action := c.Step(1)

	if c.destNode != 24 {
		t.Errorf("expected original destNode 24 to be kept after charge, got %d", c.destNode)
	}
	if action.Type != ActionMove {
		t.Errorf("expected ActionMove after charging to 100%% (no livelock), got %s", action.Type)
	}
}

func TestCarPumpBreakdownReturnsToQueueAndIgnoresOutOfService(t *testing.T) {
	rng := rand.New(rand.NewSource(3))
	gm := gridmap.NewGridMap(5, 5, 100.0, [][2]int{{0, 1}, {4, 4}})

	c := NewCar(1, 0, 24, 0.2, 100.0, 0.2, 0.25, gm, rng)
	c.state = StateCharging
	c.targetStationID = 1

	c.replyChan <- messages.QueuePositionMessage{CarID: 1, Position: 1}
	c.receiveReplies()
	if c.state != StateInLine {
		t.Errorf("expected StateInLine after pump breakdown during charge, got %s", c.state)
	}

	stations := []StationInfoView{
		{StationID: 1, NodeID: 5, Price: 0.20, QueueLength: 0, Available: false},
		{StationID: 2, NodeID: 24, Price: 0.40, QueueLength: 2, Available: true},
	}
	chosen, _, _ := c.chooseStation(stations)
	if chosen != 2 {
		t.Errorf("expected car to ignore out-of-service station 1 and pick station 2, got %d", chosen)
	}
}

func TestCarSnapshotThreadSafeAndContractFields(t *testing.T) {
	rng := rand.New(rand.NewSource(4))
	gm := gridmap.NewGridMap(5, 5, 100.0, [][2]int{{2, 2}})

	c := NewCar(7, 0, 4, 0.8, 50.0, 0.2, 0.25, gm, rng)
	snap := c.Snapshot()
	if snap.OriginNode != 0 || snap.BatteryKWh != 40.0 || snap.Route == nil {
		t.Errorf("unexpected snapshot contract fields: %+v", snap)
	}

	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		for tick := 1; tick <= 20; tick++ {
			c.Step(types.SimTime(tick))
		}
	}()
	go func() {
		defer wg.Done()
		for i := 0; i < 20; i++ {
			_ = c.Snapshot()
			_ = c.Position()
		}
	}()
	wg.Wait()
}
func TestCarMoveBySpeedPerTick(t *testing.T) {
	rng := rand.New(rand.NewSource(10))

	t.Run("AdvancesMultipleNodesWithinBudget", func(t *testing.T) {
		// Grade 10x1 com arestas de 100m; 18 km/h = 300 m/tick -> deve avançar 3 nós em 1 tick
		gm := gridmap.NewGridMap(10, 1, 100.0, [][2]int{{9, 0}})
		c := NewCar(1, 0, 9, 1.0, 100.0, 0.2, 0.25, gm, rng)
		c.SetSpeed(18.0)

		c.Step(1)
		snap := c.Snapshot()
		if snap.CurrentNode != 3 {
			t.Errorf("expected node 3 after 1 tick at 18 km/h (300m), got %d", snap.CurrentNode)
		}
		if snap.TravelTimeMin != 1 {
			t.Errorf("expected TravelTimeMin = 1, got %d", snap.TravelTimeMin)
		}
		if snap.DistanceKm < 0.299 || snap.DistanceKm > 0.301 {
			t.Errorf("expected DistanceKm = 0.3, got %f", snap.DistanceKm)
		}
	})

	t.Run("StopsAtDestinationBeforeBudgetExhausted", func(t *testing.T) {
		// 30 km/h = 500 m/tick, destino a 200m (nó 2) -> para no nó 2 com ARRIVED_DESTINATION
		gm := gridmap.NewGridMap(10, 1, 100.0, [][2]int{{9, 0}})
		c := NewCar(2, 0, 2, 1.0, 100.0, 0.2, 0.25, gm, rng)
		c.SetSpeed(30.0)

		c.Step(1)
		snap := c.Snapshot()
		if snap.CurrentNode != 2 || snap.State != StateArrivedDestination {
			t.Errorf("expected node 2 and ARRIVED_DESTINATION, got node=%d state=%s", snap.CurrentNode, snap.State)
		}
	})

	t.Run("PreservesProgressAcrossTicksOnLongEdges", func(t *testing.T) {
		// Aresta de 500m a 6 km/h (= 100 m/tick) -> deve levar exatamente 5 ticks para chegar ao nó 1
		gm := gridmap.NewGridMap(5, 1, 500.0, [][2]int{{4, 0}})
		c := NewCar(3, 0, 4, 1.0, 100.0, 0.2, 0.25, gm, rng)
		c.SetSpeed(6.0)

		for tick := 1; tick <= 4; tick++ {
			c.Step(types.SimTime(tick))
			if c.Position() != 0 {
				t.Fatalf("tick %d: expected car still on edge 0->1 (node 0), got %d", tick, c.Position())
			}
		}
		c.Step(5)
		if c.Position() != 1 {
			t.Errorf("tick 5: expected car to reach node 1 after 500m, got %d", c.Position())
		}
	})

	t.Run("NoDistanceLostBetweenTicks", func(t *testing.T) {
		// Arestas de 300m a 30 km/h (= 500 m/tick):
		// Tick 1: 300m (nó 1) + 200m de progresso; Tick 2: 100m (nó 2) + 300m (nó 3) + 100m de progresso
		gm := gridmap.NewGridMap(10, 1, 300.0, [][2]int{{9, 0}})
		c := NewCar(4, 0, 9, 1.0, 100.0, 0.2, 0.25, gm, rng)
		c.SetSpeed(30.0)

		c.Step(1)
		if c.Position() != 1 {
			t.Errorf("tick 1: expected node 1, got %d", c.Position())
		}
		c.Step(2)
		if c.Position() != 3 {
			t.Errorf("tick 2: expected node 3 (1000m total = 3x300m + 100m), got %d", c.Position())
		}
	})
}
