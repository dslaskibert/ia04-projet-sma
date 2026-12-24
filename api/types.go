// Package api définit les types du contrat de données entre le moteur, le backend et le frontend
// Suit strictement le contrat API donné par Arthur
// types utilisés pour la sérialisation JSON vers le frontend
package api

// SimulationSnapshot : contrat principal publié par le moteur après chaque tick
type SimulationSnapshot struct {
	Simulation  SimulationState   `json:"simulation"`
	Cars        []CarState        `json:"cars"`
	Stations    []StationState    `json:"stations"`
	Electricity *ElectricityState `json:"electricity,omitempty"`
	Metrics     SimulationMetrics `json:"metrics"`
	Events      []SimulationEvent `json:"events"`

	// arêtes coupées en direct (ToggleEdge), absent si aucune
	DisabledEdges []DisabledEdge `json:"disabledEdges,omitempty"`
}

// DisabledEdge : une arête coupée, donnée par ses deux noeuds (les mêmes IDs que dans MapEdge)
// la rue est coupée dans les deux sens, donc l'ordre de from et to ne compte pas
type DisabledEdge struct {
	FromNodeID string `json:"fromNodeId"`
	ToNodeID   string `json:"toNodeId"`
}

// SimulationState : état général de l'exécution
type SimulationState struct {
	ID         string           `json:"id"`
	Tick       int64            `json:"tick"`
	Status     SimulationStatus `json:"status"`
	MapVersion string           `json:"mapVersion"`
}

// SimulationStatus
// idle/paused/stopped réservés pour une extension
type SimulationStatus string

const (
	// StatusIdle SimulationStatus = "idle"
	StatusRunning SimulationStatus = "running"
	// StatusPaused SimulationStatus = "paused"
	// StatusStopped SimulationStatus = "stopped"
	StatusCompleted SimulationStatus = "completed"
)

// CarState : état d'un véhicule au tick courant
type CarState struct {
	ID                 string      `json:"id"`
	Position           CarPosition `json:"position"`
	OriginNodeID       string      `json:"originNodeId"`
	DestinationNodeID  string      `json:"destinationNodeId"`
	Route              []string    `json:"route"`
	BatteryKWh         float64     `json:"batteryKWh"`
	BatteryCapacityKWh float64     `json:"batteryCapacityKWh"`
	Status             CarStatus   `json:"status"`
	TargetStationID    string      `json:"targetStationId"`
	CurrentStationID   string      `json:"currentStationId"`
	Strategy           string      `json:"strategy"`
	TravelTimeMin      int         `json:"travelTimeMin"`
	WaitingTimeMin     int         `json:"waitingTimeMin"`
	ChargingTimeMin    int         `json:"chargingTimeMin"`
	DistanceKm         float64     `json:"distanceKm"`
	StationChanges     int         `json:"stationChanges"`
}

// CarStatus : état simulé d'un véhicule, valeurs du contrat.
type CarStatus string

const (
	CarMoving    CarStatus = "moving"
	CarToStation CarStatus = "to_station"
	CarQueued    CarStatus = "queued"
	CarCharging  CarStatus = "charging"
	CarStranded  CarStatus = "stranded"
	CarArrived   CarStatus = "arrived"
)

// CarPosition : localisation d'un véhicule dans le graphe
type CarPosition struct {
	NodeID       string  `json:"nodeId"`       // toujours renseigné au J3
	EdgeID       string  `json:"edgeId"`       // toujours vide au J3
	EdgeProgress float64 `json:"edgeProgress"` // toujours égale à 0 au J3
}

// StationState : état d'une station de recharge
type StationState struct {
	ID              string      `json:"id"`
	NodeID          string      `json:"nodeId"`
	Status          string      `json:"status"`
	PricePerKWh     float64     `json:"pricePerKWh"`
	QueueCarIDs     []string    `json:"queueCarIds"`
	Pumps           []PumpState `json:"pumps"`
	ServedCars      int         `json:"servedCars"`
	Revenue         float64     `json:"revenue"`
	EnergySoldKWh   float64     `json:"energySoldKWh"`
	TotalWaitingMin int64       `json:"totalWaitingMin"`
	CompletedWaits  int         `json:"completedWaits"`
}

// PumpState : état individuel d’une borne de recharge
type PumpState struct {
	ID      string  `json:"id"`
	Status  string  `json:"status"` // "available", "occupied" ou "broken"
	CarID   string  `json:"carId"`  // chaîne vide si aucune voiture branchée
	PowerKW float64 `json:"powerKW"`
}

// ElectricityState : état du réseau électrique
// Non requis au J3 ; absent si non implémenté.
type ElectricityState struct {
	AvailablePowerKW     float64 `json:"availablePowerKW"`
	RequestedPowerKW     float64 `json:"requestedPowerKW"`
	UsedPowerKW          float64 `json:"usedPowerKW"`
	WholesalePricePerKWh float64 `json:"wholesalePricePerKWh"`
	TotalEnergyKWh       float64 `json:"totalEnergyKWh"`
}

// SimulationMetrics : indicateurs globaux instantanés et cumulés
type SimulationMetrics struct {
	TotalCarsCreated       int     `json:"totalCarsCreated"`
	ActiveCars             int     `json:"activeCars"`
	ArrivedCars            int     `json:"arrivedCars"`
	StrandedCars           int     `json:"strandedCars"`
	MovingCars             int     `json:"movingCars"`
	QueuedCars             int     `json:"queuedCars"`
	ChargingCars           int     `json:"chargingCars"`
	AverageTravelTimeMin   float64 `json:"averageTravelTimeMin"`
	AverageWaitingTimeMin  float64 `json:"averageWaitingTimeMin"`
	OccupationRate         float64 `json:"occupationRate"`
	TotalEnergyConsumedKWh float64 `json:"totalEnergyConsumedKWh"`
	TotalRevenue           float64 `json:"totalRevenue"`
	TotalStationChanges    int     `json:"totalStationChanges"`
}

// SimulationEvent : événement ponctuel
// Extension optionnelle après le J3 ; aucun bus d’événements exigé pour le J3.
type SimulationEvent struct {
	Type      string `json:"type"`
	CarID     string `json:"carId,omitempty"`
	StationID string `json:"stationId,omitempty"`
	PumpID    string `json:"pumpId,omitempty"`
	Message   string `json:"message,omitempty"`
}

// MapDefinition : Contrat complémentaire reçu au départ ou lorsque la carte change
type MapDefinition struct {
	Version string    `json:"version"`
	Nodes   []MapNode `json:"nodes"`
	Edges   []MapEdge `json:"edges"`
}

type MapNode struct {
	ID string  `json:"id"`
	X  float64 `json:"x"`
	Y  float64 `json:"y"`
}

type MapEdge struct {
	ID         string  `json:"id"`
	FromNodeID string  `json:"fromNodeId"`
	ToNodeID   string  `json:"toNodeId"`
	LengthKm   float64 `json:"lengthKm"`
	Directed   bool    `json:"directed"`
}
