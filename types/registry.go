package types

// annuaire des agents de la simulation
// permet aux agents de communiquer entre eux
type Registry interface {
	// la station associée à l'ID
	StationByID(id StationID) StationHandle

	// toutes les stations
	AllStations() []StationHandle

	// la voiture associée à l'ID
	CarByID(id CarID) CarHandle

	InfoBoard() InfoBoardHandle
}

// vue minimale qu'un agent a sur une station via le registre
type StationHandle interface {
	ID() StationID
	Position() NodeID
	Inbox() chan<- any // chan<- messages.StationMessage pour la station
}

// vue minimale qu'un agent a sur une voiture via le registre
type CarHandle interface {
	ID() CarID
	Position() NodeID
}

// Informations publiques d'une station, partagées sans couplage entre packages
type StationInfo struct {
	StationID   StationID
	NodeID      NodeID
	Price       Price
	QueueLength int
	FreePumps   int
	NbPumps     int
	Available   bool
	Timestamp   SimTime
}

// Interface optionnelle implémentée par une station pour exposer ses infos publiques
type StationInfoProvider interface {
	StationInfo() StationInfo
}

// vue minimale qu'un agent a sur le tableau d'info via le registre
type InfoBoardHandle interface {
	StationInfos() []StationInfo
	StationInfo(id StationID) (StationInfo, bool)
	Inbox() chan<- any
}
