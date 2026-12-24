package simulation

import (
	"fmt"
	"sort"

	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/station"
	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// construit à la fin des ticks un SimulationSnapshot à partir de l'état du moteur.
func (simu *Simu) buildSnapshot(tick int64, status api.SimulationStatus) api.SimulationSnapshot {
	// Cars : on trie par ID pour un JSON déterministe (les maps Go sont aléatoires)
	carIDs := make([]types.CarID, 0, len(simu.carByID))
	for id := range simu.carByID {
		carIDs = append(carIDs, id)
	}
	sort.Slice(carIDs, func(i, j int) bool { return carIDs[i] < carIDs[j] })

	// cast vers *car.Car pour accéder à Snapshot()
	carStates := make([]api.CarState, 0, len(carIDs))
	for _, id := range carIDs {
		if c, ok := simu.carByID[id].(*car.Car); ok {
			carStates = append(carStates, carViewToAPI(c.Snapshot()))
		}
	}

	// pareil avec *station.Station
	stationIDs := make([]types.StationID, 0, len(simu.stationByID))
	for id := range simu.stationByID {
		stationIDs = append(stationIDs, id)
	}
	sort.Slice(stationIDs, func(i, j int) bool { return stationIDs[i] < stationIDs[j] })

	stationStates := make([]api.StationState, 0, len(stationIDs))
	for _, id := range stationIDs {
		if s, ok := simu.stationByID[id].(*station.Station); ok {
			stationStates = append(stationStates, stationViewToAPI(s.Snapshot()))
		}
	}

	metrics := buildMetrics(carStates, stationStates)

	return api.SimulationSnapshot{
		Simulation: api.SimulationState{
			ID:         simu.id,
			Tick:       tick,
			Status:     status,
			MapVersion: "v1",
		},
		Cars:          carStates,
		Stations:      stationStates,
		Electricity:   simu.electricityState(),
		Metrics:       metrics,
		Events:        []api.SimulationEvent{}, // J3 liste vide
		DisabledEdges: simu.disabledEdgesToAPI(),
	}
}

// liste des arêtes coupées, triée pour un JSON déterministe
func (simu *Simu) disabledEdgesToAPI() []api.DisabledEdge {
	if len(simu.disabledEdges) == 0 {
		return nil
	}
	keys := make([][2]types.NodeID, 0, len(simu.disabledEdges))
	for k := range simu.disabledEdges {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if keys[i][0] != keys[j][0] {
			return keys[i][0] < keys[j][0]
		}
		return keys[i][1] < keys[j][1]
	})
	out := make([]api.DisabledEdge, 0, len(keys))
	for _, k := range keys {
		out = append(out, api.DisabledEdge{
			FromNodeID: fmt.Sprintf("node-%d", k[0]),
			ToNodeID:   fmt.Sprintf("node-%d", k[1]),
		})
	}
	return out
}

// convertit le Snapshot() d'une voiture vers le format du contrat (id deviennent str)
func carViewToAPI(v car.CarView) api.CarState {
	pos := api.CarPosition{
		NodeID:       fmt.Sprintf("node-%d", v.CurrentNode),
		EdgeID:       "", // J3 toujours vide
		EdgeProgress: 0,  // J3 toujours 0
	}
	return api.CarState{
		ID:                 fmt.Sprintf("car-%d", v.ID),
		Position:           pos,
		OriginNodeID:       fmt.Sprintf("node-%d", v.OriginNode),
		DestinationNodeID:  fmt.Sprintf("node-%d", v.DestNode),
		Route:              nodeIDsToStrings(v.Route),
		BatteryKWh:         v.BatteryKWh,
		BatteryCapacityKWh: v.MaxBattery,
		Status:             carStateToStatus(v.State),
		TargetStationID:    stationIDToString(v.TargetStationID),
		CurrentStationID:   stationIDToString(v.CurrentStationID),
		Strategy:           v.Strategy,
		TravelTimeMin:      v.TravelTimeMin,
		WaitingTimeMin:     v.WaitingTimeMin,
		ChargingTimeMin:    v.ChargingTimeMin,
		DistanceKm:         v.DistanceKm,
		StationChanges:     v.StationChanges,
	}
}

// conversion ID en str
func nodeIDsToStrings(nodes []types.NodeID) []string {
	out := make([]string, len(nodes))
	for i, id := range nodes {
		out[i] = fmt.Sprintf("node-%d", id)
	}
	return out
}

func stationIDToString(id types.StationID) string {
	if id == 0 {
		return ""
	}
	return fmt.Sprintf("station-%d", id)
}

// convertit l'état interne en CarStatus du contrat
func carStateToStatus(s car.CarState) api.CarStatus {
	switch s {
	case car.StateInRoute:
		return api.CarMoving
	case car.StateToStation:
		return api.CarToStation
	case car.StateAtStation, car.StateInLine:
		return api.CarQueued
	case car.StateCharging:
		return api.CarCharging
	case car.StateArrivedDestination:
		return api.CarArrived
	case car.StateBrokenDown:
		return api.CarStranded
	default:
		return api.CarMoving
	}
}

// convertit le Snapshot() d'une station vers format du contrat
func stationViewToAPI(v station.StationView) api.StationState {
	pumps := make([]api.PumpState, len(v.Pumps))
	for i, p := range v.Pumps {
		carID := ""
		if p.CarID != 0 {
			carID = fmt.Sprintf("car-%d", p.CarID)
		}
		pumps[i] = api.PumpState{
			ID:      fmt.Sprintf("p%d", i+1),
			Status:  p.Status,
			CarID:   carID,
			PowerKW: p.PowerKW,
		}
	}

	queueIDs := make([]string, len(v.Queue))
	for i, id := range v.Queue {
		queueIDs[i] = fmt.Sprintf("car-%d", id)
	}

	return api.StationState{
		ID:              fmt.Sprintf("station-%d", v.ID),
		NodeID:          fmt.Sprintf("node-%d", v.Node),
		Status:          v.Status,
		PricePerKWh:     float64(v.Price),
		QueueCarIDs:     queueIDs,
		Pumps:           pumps,
		ServedCars:      v.ServedCars,
		Revenue:         float64(v.Revenue),
		EnergySoldKWh:   v.EnergySoldKWh,
		TotalWaitingMin: v.TotalWaitingMin,
		CompletedWaits:  v.CompletedWaits,
	}
}

// calcule indicateurs globaux
// J3 AverageWaitingTimeMin et OccupationRate (2 demandés par Arthur)
func buildMetrics(cars []api.CarState, stations []api.StationState) api.SimulationMetrics {
	var m api.SimulationMetrics
	m.TotalCarsCreated = len(cars)

	var travelTimeSum float64
	var travelTimeCount int

	for _, c := range cars {
		switch c.Status {
		case api.CarMoving, api.CarToStation:
			m.MovingCars++
			m.ActiveCars++
		case api.CarQueued:
			m.QueuedCars++
			m.ActiveCars++
		case api.CarCharging:
			m.ChargingCars++
			m.ActiveCars++
		case api.CarArrived:
			m.ArrivedCars++
		case api.CarStranded:
			m.StrandedCars++
		}

		if c.TravelTimeMin > 0 {
			travelTimeSum += float64(c.TravelTimeMin)
			travelTimeCount++
		}

		// énergie consommée approximée par la capacité - batterie actuelle (vraie valeur demanderait un total côté Car à affiner plus tard)
		m.TotalEnergyConsumedKWh += c.BatteryCapacityKWh - c.BatteryKWh
		m.TotalStationChanges += c.StationChanges
	}

	// compteurs stations
	var totalWaitSum int64
	var completedWaits int
	var totalPumps int
	var occupiedPumps int

	for _, s := range stations {
		totalWaitSum += s.TotalWaitingMin
		completedWaits += s.CompletedWaits
		m.TotalRevenue += s.Revenue

		// Taux d'occupation (hors broken)
		for _, p := range s.Pumps {
			if p.Status != "broken" {
				totalPumps++
				if p.Status == "occupied" {
					occupiedPumps++
				}
			}
		}
	}

	// Moyennes (sans division par zéro)
	if travelTimeCount > 0 {
		m.AverageTravelTimeMin = travelTimeSum / float64(travelTimeCount)
	}
	if completedWaits > 0 {
		m.AverageWaitingTimeMin = float64(totalWaitSum) / float64(completedWaits)
	}
	if totalPumps > 0 {
		m.OccupationRate = float64(occupiedPumps) / float64(totalPumps)
	}

	return m
}

// Envoie un snapshot sur le channel
func (simu *Simu) publishSnapshot(snap api.SimulationSnapshot) {
	simu.snapshots <- snap
}

// construit l'état du réseau si branché
func (simu *Simu) electricityState() *api.ElectricityState {
	if simu.grid == nil {
		return nil
	}
	st := simu.grid.State()
	return &api.ElectricityState{
		AvailablePowerKW:     st.AvailablePowerKW,
		RequestedPowerKW:     st.RequestedPowerKW,
		UsedPowerKW:          st.UsedPowerKW,
		WholesalePricePerKWh: float64(st.WholesalePricePerKWh),
		TotalEnergyKWh:       st.TotalEnergyKWh,
	}
}
