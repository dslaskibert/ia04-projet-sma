package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/infoboard"
	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/simulation"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

const (
	intervalleTickParDefaut = 250 * time.Millisecond
	intervalleTickMaxMs     = 1000
	messageFilePleine       = "file de commandes pleine, réessaie dans un instant"
)

// Serveur conserve la simulation actuellement accessible au frontend.
type Serveur struct {
	mu             sync.Mutex
	simulation     *simulationHTTP
	clientConnecte bool
}

type simulationHTTP struct {
	mu           sync.RWMutex
	simu         *simulation.Simu
	creerVoiture func(types.CarID) agent.Agent
	carte        api.MapDefinition
	resultats    []ResultatBackend
	changement   chan struct{}
	termine      chan struct{}
	enCours      bool
}

// NouveauServeur crée le serveur HTTP sans simulation active.
func NouveauServeur() *Serveur {
	return &Serveur{}
}

// Handler retourne les routes HTTP du backend.
func (s *Serveur) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/simulation", s.demarrerSimulation)
	mux.HandleFunc("POST /api/simulation/speed", s.modifierVitesse)
	mux.HandleFunc("POST /api/simulation/infoboard", s.modifierInfoBoard)
	mux.HandleFunc("POST /api/simulation/cars", s.ajouterVoiture)
	mux.HandleFunc("DELETE /api/simulation/cars/{id}", s.supprimerVoiture)
	mux.HandleFunc("POST /api/simulation/stations/{id}/breakdown", s.modifierPanneStation)
	mux.HandleFunc("POST /api/simulation/edges", s.modifierArete)
	mux.HandleFunc("POST /api/simulation/pause", s.modifierPause)
	mux.HandleFunc("GET /api/simulation/pause", s.lirePause)
	mux.HandleFunc("GET /api/map", s.envoyerCarte)
	mux.HandleFunc("GET /api/events", s.envoyerEvenements)
	return avecCORS(mux)
}

func (s *Serveur) demarrerSimulation(w http.ResponseWriter, r *http.Request) {
	intervalle, err := lireIntervalleInitial(r)
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}
	var cfg config.Config
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&cfg); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if err := cfg.Validate(); err != nil {
		repondreErreur(w, http.StatusBadRequest, "configuration invalide: "+err.Error())
		return
	}
	if cfg.Map.Type == "compiegne" && cfg.Map.DataPath != "data/compiegne.json" && cfg.Map.DataPath != "data/compiegne_large.json" {
		repondreErreur(w, http.StatusBadRequest, "map.DataPath ne fait pas partie des cartes autorisées")
		return
	}

	s.mu.Lock()
	if s.simulation != nil && s.simulation.estEnCours() {
		s.mu.Unlock()
		repondreErreur(w, http.StatusConflict, "une simulation est déjà en cours")
		return
	}
	simu, creerVoiture, err := initialiserSimulation("sim-001", &cfg)
	if err != nil {
		s.mu.Unlock()
		repondreErreur(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	simu.SetTickInterval(intervalle)
	execution := &simulationHTTP{
		simu:         simu,
		creerVoiture: creerVoiture,
		carte:        simu.MapDefinition(),
		resultats:    make([]ResultatBackend, 0),
		changement:   make(chan struct{}, 1),
		termine:      make(chan struct{}),
		enCours:      true,
	}
	s.simulation = execution
	s.mu.Unlock()

	resultats := make(chan ResultatBackend)
	go ConsommerSnapshots(simu.Snapshots(), resultats)
	go execution.consommerResultats(resultats)
	contexte, annuler := context.WithCancel(context.Background())
	go func() {
		simu.Run(contexte, cfg.MaxTicks)
		annuler()
	}()

	repondreJSON(w, http.StatusAccepted, map[string]string{"status": "started"})
}

func (s *Serveur) simulationCourante() *simulationHTTP {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.simulation
}

func (s *Serveur) modifierVitesse(w http.ResponseWriter, r *http.Request) {
	var requete struct {
		TickIntervalMs *int64 `json:"tickIntervalMs"`
	}
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&requete); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if requete.TickIntervalMs == nil {
		repondreErreur(w, http.StatusBadRequest, "tickIntervalMs est requis")
		return
	}
	intervalle, err := convertirIntervalleMs(*requete.TickIntervalMs)
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	execution.simu.SetTickInterval(intervalle)
	repondreJSON(w, http.StatusOK, map[string]int64{"tickIntervalMs": *requete.TickIntervalMs})
}

func (s *Serveur) modifierInfoBoard(w http.ResponseWriter, r *http.Request) {
	var requete struct {
		Mode *string `json:"mode"`
	}
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&requete); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if requete.Mode == nil {
		repondreErreur(w, http.StatusBadRequest, "mode est requis")
		return
	}
	mode := infoboard.Mode(*requete.Mode)
	switch mode {
	case infoboard.ModePerfect, infoboard.ModeDelayed, infoboard.ModeNoisy, infoboard.ModeRelayed:
	default:
		repondreErreur(w, http.StatusBadRequest, "mode invalide")
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	tableau, ok := execution.simu.InfoBoard().(*infoboard.InfoBoard)
	if !ok || tableau == nil {
		repondreErreur(w, http.StatusInternalServerError, "tableau d'information indisponible")
		return
	}
	tableau.SetMode(mode)
	repondreJSON(w, http.StatusOK, map[string]string{"mode": string(tableau.Mode())})
}

func (s *Serveur) ajouterVoiture(w http.ResponseWriter, _ *http.Request) {
	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	if !execution.simu.SpawnCar(execution.creerVoiture) {
		repondreErreur(w, http.StatusServiceUnavailable, messageFilePleine)
		return
	}
	repondreJSON(w, http.StatusAccepted, map[string]string{"status": "queued"})
}

func (s *Serveur) supprimerVoiture(w http.ResponseWriter, r *http.Request) {
	idBrut := r.PathValue("id")
	carID, err := parserIDVoiture(idBrut)
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	statut, trouve := execution.statutVoiture(idBrut)
	if !trouve {
		repondreErreur(w, http.StatusNotFound, "voiture introuvable")
		return
	}
	// Vérification basée sur le dernier snapshot reçu : l'état peut évoluer avant le prochain tick,
	// la protection définitive est faite par le moteur dans cmdRemoveCar.apply
	if statut == api.CarQueued || statut == api.CarCharging {
		repondreErreur(w, http.StatusConflict, "impossible de supprimer une voiture en attente ou en charge")
		return
	}
	if !execution.simu.RemoveCar(carID) {
		repondreErreur(w, http.StatusServiceUnavailable, messageFilePleine)
		return
	}
	repondreJSON(w, http.StatusAccepted, map[string]string{"status": "queued"})
}

func parserIDVoiture(brut string) (types.CarID, error) {
	reste, ok := strings.CutPrefix(brut, "car-")
	if !ok {
		return 0, fmt.Errorf("identifiant de voiture invalide")
	}
	id, err := strconv.Atoi(reste)
	if err != nil || id <= 0 || fmt.Sprintf("car-%d", id) != brut {
		return 0, fmt.Errorf("identifiant de voiture invalide")
	}
	return types.CarID(id), nil
}

func (s *Serveur) modifierPanneStation(w http.ResponseWriter, r *http.Request) {
	stationID, err := parserIDStation(r.PathValue("id"))
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}

	var requete struct {
		Broken *bool `json:"broken"`
	}
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&requete); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if requete.Broken == nil {
		repondreErreur(w, http.StatusBadRequest, "broken est requis")
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	station := execution.simu.StationByID(stationID)
	if station == nil {
		repondreErreur(w, http.StatusNotFound, "station introuvable")
		return
	}

	select {
	case station.Inbox() <- messages.StationBreakdownMessage{Broken: *requete.Broken}:
		repondreJSON(w, http.StatusAccepted, map[string]string{"status": "queued"})
	case <-execution.termine:
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
	case <-r.Context().Done():
		return
	}
}

func parserIDStation(brut string) (types.StationID, error) {
	reste, ok := strings.CutPrefix(brut, "station-")
	if !ok {
		return 0, fmt.Errorf("identifiant de station invalide")
	}
	id, err := strconv.Atoi(reste)
	if err != nil || id <= 0 || fmt.Sprintf("station-%d", id) != brut {
		return 0, fmt.Errorf("identifiant de station invalide")
	}
	return types.StationID(id), nil
}

func (s *Serveur) modifierArete(w http.ResponseWriter, r *http.Request) {
	var requete struct {
		FromNodeID *string `json:"fromNodeId"`
		ToNodeID   *string `json:"toNodeId"`
		Disabled   *bool   `json:"disabled"`
	}
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&requete); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if requete.FromNodeID == nil || requete.ToNodeID == nil || requete.Disabled == nil {
		repondreErreur(w, http.StatusBadRequest, "fromNodeId, toNodeId et disabled sont requis")
		return
	}
	fromID, err := parserIDNoeud(*requete.FromNodeID)
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}
	toID, err := parserIDNoeud(*requete.ToNodeID)
	if err != nil {
		repondreErreur(w, http.StatusBadRequest, err.Error())
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	if !execution.areteExiste(*requete.FromNodeID, *requete.ToNodeID) {
		repondreErreur(w, http.StatusNotFound, "arête introuvable")
		return
	}
	if !execution.simu.ToggleEdge(fromID, toID, *requete.Disabled) {
		repondreErreur(w, http.StatusServiceUnavailable, messageFilePleine)
		return
	}
	repondreJSON(w, http.StatusAccepted, map[string]string{"status": "queued"})
}

func parserIDNoeud(brut string) (types.NodeID, error) {
	reste, ok := strings.CutPrefix(brut, "node-")
	if !ok {
		return 0, fmt.Errorf("identifiant de nœud invalide")
	}
	id, err := strconv.Atoi(reste)
	if err != nil || id < 0 || fmt.Sprintf("node-%d", id) != brut {
		return 0, fmt.Errorf("identifiant de nœud invalide")
	}
	return types.NodeID(id), nil
}

func (s *Serveur) modifierPause(w http.ResponseWriter, r *http.Request) {
	var requete struct {
		Paused *bool `json:"paused"`
	}
	decodeur := json.NewDecoder(r.Body)
	decodeur.DisallowUnknownFields()
	if err := decodeur.Decode(&requete); err != nil {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: "+err.Error())
		return
	}
	var supplement any
	if err := decodeur.Decode(&supplement); err != io.EOF {
		repondreErreur(w, http.StatusBadRequest, "JSON invalide: plusieurs valeurs reçues")
		return
	}
	if requete.Paused == nil {
		repondreErreur(w, http.StatusBadRequest, "paused est requis")
		return
	}

	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if !execution.estEnCours() {
		repondreErreur(w, http.StatusConflict, "la simulation est terminée")
		return
	}
	execution.simu.SetPaused(*requete.Paused)
	repondreJSON(w, http.StatusOK, map[string]bool{"paused": *requete.Paused})
}

// le frontend retrouve la pause après un reload de la page
func (s *Serveur) lirePause(w http.ResponseWriter, _ *http.Request) {
	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	// une simu terminée n'est jamais « en pause », même si le drapeau est resté levé
	enPause := execution.estEnCours() && execution.simu.Paused()
	repondreJSON(w, http.StatusOK, map[string]bool{"paused": enPause})
}

func lireIntervalleInitial(r *http.Request) (time.Duration, error) {
	parametres := r.URL.Query()
	if !parametres.Has("tickIntervalMs") {
		return intervalleTickParDefaut, nil
	}
	brut := parametres.Get("tickIntervalMs")
	if brut == "" {
		return 0, fmt.Errorf("tickIntervalMs invalide: valeur vide")
	}
	ms, err := strconv.ParseInt(brut, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("tickIntervalMs invalide: entier attendu")
	}
	return convertirIntervalleMs(ms)
}

func convertirIntervalleMs(ms int64) (time.Duration, error) {
	if ms < 0 || ms > intervalleTickMaxMs {
		return 0, fmt.Errorf("tickIntervalMs doit être compris entre 0 et %d", intervalleTickMaxMs)
	}
	return time.Duration(ms) * time.Millisecond, nil
}

func (s *Serveur) envoyerCarte(w http.ResponseWriter, _ *http.Request) {
	execution := s.simulationCourante()
	if execution == nil {
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	repondreJSON(w, http.StatusOK, execution.carte)
}

func (s *Serveur) envoyerEvenements(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	execution := s.simulation
	if execution == nil {
		s.mu.Unlock()
		repondreErreur(w, http.StatusNotFound, "aucune simulation")
		return
	}
	if s.clientConnecte {
		s.mu.Unlock()
		repondreErreur(w, http.StatusConflict, "un client SSE est déjà connecté")
		return
	}
	s.clientConnecte = true
	s.mu.Unlock()
	defer s.deconnecterClient()

	flusher, ok := w.(http.Flusher)
	if !ok {
		repondreErreur(w, http.StatusInternalServerError, "streaming non supporté")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")

	index := 0
	for {
		resultats, terminee := execution.resultatsDepuis(index)
		for _, resultat := range resultats {
			donnees, err := json.Marshal(resultat)
			if err != nil {
				return
			}
			if _, err := fmt.Fprintf(w, "data: %s\n\n", donnees); err != nil {
				return
			}
			index++
			flusher.Flush()
		}
		if terminee && len(resultats) == 0 {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-execution.changement:
		case <-execution.termine:
		}
	}
}

func (e *simulationHTTP) consommerResultats(resultats <-chan ResultatBackend) {
	for resultat := range resultats {
		e.mu.Lock()
		e.resultats = append(e.resultats, resultat)
		e.mu.Unlock()
		select {
		case e.changement <- struct{}{}:
		default:
		}
	}
	e.mu.Lock()
	e.enCours = false
	close(e.termine)
	e.mu.Unlock()
}

func (e *simulationHTTP) estEnCours() bool {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.enCours
}

func (e *simulationHTTP) statutVoiture(id string) (api.CarStatus, bool) {
	e.mu.RLock()
	defer e.mu.RUnlock()
	if len(e.resultats) == 0 {
		return "", false
	}
	dernier := e.resultats[len(e.resultats)-1]
	for _, voiture := range dernier.Snapshot.Cars {
		if voiture.ID == id {
			return voiture.Status, true
		}
	}
	return "", false
}

func (e *simulationHTTP) areteExiste(fromID, toID string) bool {
	for _, arete := range e.carte.Edges {
		if (arete.FromNodeID == fromID && arete.ToNodeID == toID) ||
			(arete.FromNodeID == toID && arete.ToNodeID == fromID) {
			return true
		}
	}
	return false
}

func (s *Serveur) deconnecterClient() {
	s.mu.Lock()
	s.clientConnecte = false
	s.mu.Unlock()
}

func (e *simulationHTTP) resultatsDepuis(index int) ([]ResultatBackend, bool) {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return append([]ResultatBackend(nil), e.resultats[index:]...), !e.enCours
}

func avecCORS(suivant http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origine := r.Header.Get("Origin")
		if origine == "http://localhost:5173" || origine == "http://127.0.0.1:5173" {
			w.Header().Set("Access-Control-Allow-Origin", origine)
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		suivant.ServeHTTP(w, r)
	})
}

func repondreJSON(w http.ResponseWriter, statut int, valeur any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(statut)
	_ = json.NewEncoder(w).Encode(valeur)
}

func repondreErreur(w http.ResponseWriter, statut int, message string) {
	repondreJSON(w, statut, map[string]string{"error": message})
}
