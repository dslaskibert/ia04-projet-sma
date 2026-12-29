package backend_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/backend"
	"github.com/dslaskibert/ia04-projet-sma/config"
)

func configurationHTTP(t *testing.T) config.Config {
	t.Helper()
	cfg, err := config.Load("../configs/minimal.yaml")
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxTicks = 2
	cfg.Cars.Count = 0
	cfg.Stations.Failures.RatePerHour = 0
	return *cfg
}

func demarrerHTTP(t *testing.T, client *http.Client, url string, cfg config.Config) {
	t.Helper()
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err := client.Post(url+"/api/simulation", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	defer reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		message, _ := io.ReadAll(reponse.Body)
		t.Fatalf("démarrage HTTP = %d: %s", reponse.StatusCode, message)
	}
}

func lireSSE(t *testing.T, corps io.Reader) []backend.ResultatBackend {
	t.Helper()
	var resultats []backend.ResultatBackend
	scanner := bufio.NewScanner(corps)
	for scanner.Scan() {
		if !strings.HasPrefix(scanner.Text(), "data: ") {
			continue
		}
		var resultat backend.ResultatBackend
		if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &resultat); err != nil {
			t.Fatal(err)
		}
		resultats = append(resultats, resultat)
	}
	if err := scanner.Err(); err != nil {
		t.Fatal(err)
	}
	return resultats
}

type reponseBloquee struct {
	header    http.Header
	commence  chan struct{}
	debloquer chan struct{}
	uneFois   sync.Once
}

func (r *reponseBloquee) Header() http.Header { return r.header }
func (r *reponseBloquee) WriteHeader(_ int)   {}
func (r *reponseBloquee) Flush()              {}
func (r *reponseBloquee) Write(donnees []byte) (int, error) {
	r.uneFois.Do(func() { close(r.commence) })
	<-r.debloquer
	return len(donnees), nil
}

func TestServeurRejetteLesConfigurationsInvalides(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	reponse, err := http.Post(serveur.URL+"/api/simulation", "application/json", strings.NewReader("{"))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusBadRequest {
		t.Fatalf("JSON invalide = %d", reponse.StatusCode)
	}

	cfg := configurationHTTP(t)
	cfg.Map.Type = "compiegne"
	cfg.Map.DataPath = "/etc/passwd"
	cfg.Map.StationLatLons = [][2]float64{{49, 2}}
	donnees, _ := json.Marshal(cfg)
	reponse, err = http.Post(serveur.URL+"/api/simulation", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusBadRequest {
		t.Fatalf("chemin interdit = %d", reponse.StatusCode)
	}
}

func TestServeurTransmetCarteHistoriqueEtSnapshotTerminale(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()
	demarrerHTTP(t, serveur.Client(), serveur.URL, configurationHTTP(t))

	reponse, err := serveur.Client().Get(serveur.URL + "/api/map")
	if err != nil {
		t.Fatal(err)
	}
	var carte api.MapDefinition
	if err := json.NewDecoder(reponse.Body).Decode(&carte); err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if len(carte.Nodes) == 0 || len(carte.Edges) == 0 {
		t.Fatalf("carte incomplète: %+v", carte)
	}

	reponse, err = serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer reponse.Body.Close()
	if reponse.Header.Get("Content-Type") != "text/event-stream" {
		t.Fatalf("Content-Type = %q", reponse.Header.Get("Content-Type"))
	}
	resultats := lireSSE(t, reponse.Body)
	if len(resultats) != 3 {
		t.Fatalf("messages SSE = %d, attendus 3", len(resultats))
	}
	if resultats[0].Snapshot.Simulation.Tick != 1 || resultats[1].Snapshot.Simulation.Tick != 2 {
		t.Fatalf("ticks = %d, %d", resultats[0].Snapshot.Simulation.Tick, resultats[1].Snapshot.Simulation.Tick)
	}
	final := resultats[2]
	if final.Snapshot.Simulation.Tick != 2 || final.Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("snapshot terminal = %+v", final.Snapshot.Simulation)
	}
	if final.StatistiquesVoitures == nil || final.StatistiquesStations == nil {
		t.Fatal("les quatre groupes statistiques doivent être sérialisés")
	}
}

func TestServeurRetransmetToutLHistoriqueApresReconnexion(t *testing.T) {
	handler := backend.NouveauServeur().Handler()
	serveur := httptest.NewServer(handler)
	defer serveur.Close()
	demarrerHTTP(t, serveur.Client(), serveur.URL, configurationHTTP(t))

	for connexion := 1; connexion <= 2; connexion++ {
		reponse, err := serveur.Client().Get(serveur.URL + "/api/events")
		if err != nil {
			t.Fatal(err)
		}
		resultats := lireSSE(t, reponse.Body)
		reponse.Body.Close()
		if len(resultats) != 3 {
			t.Fatalf("connexion %d: messages = %d, attendus 3", connexion, len(resultats))
		}
	}

	premier := &reponseBloquee{header: make(http.Header), commence: make(chan struct{}), debloquer: make(chan struct{})}
	premierTermine := make(chan struct{})
	go func() {
		handler.ServeHTTP(premier, httptest.NewRequest(http.MethodGet, "/api/events", nil))
		close(premierTermine)
	}()
	<-premier.commence
	second := httptest.NewRecorder()
	handler.ServeHTTP(second, httptest.NewRequest(http.MethodGet, "/api/events", nil))
	if second.Code != http.StatusConflict {
		t.Fatalf("seconde connexion SSE = %d, attendu 409", second.Code)
	}
	close(premier.debloquer)
	<-premierTermine

	demarrerHTTP(t, serveur.Client(), serveur.URL, configurationHTTP(t))
}

func TestServeurAppliqueIntervalleParDefautSansModifierInitialiserSimulation(t *testing.T) {
	cfg := configurationHTTP(t)

	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	debutHTTP := time.Now()
	demarrerHTTP(t, serveur.Client(), serveur.URL, cfg)
	reponse, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats := lireSSE(t, reponse.Body)
	reponse.Body.Close()
	dureeHTTP := time.Since(debutHTTP)

	if len(resultats) != 3 || resultats[2].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats HTTP inattendus: %d", len(resultats))
	}
	if dureeHTTP < 200*time.Millisecond {
		t.Fatalf("durée HTTP = %v, attente d'au moins 200ms pour l'intervalle par défaut", dureeHTTP)
	}

	simu, err := backend.InitialiserSimulation("sim-cli", &cfg)
	if err != nil {
		t.Fatal(err)
	}
	debutCLI := time.Now()
	go func() {
		for range simu.Snapshots() {
		}
	}()
	ctx, annuler := context.WithCancel(context.Background())
	defer annuler()
	simu.Run(ctx, cfg.MaxTicks)
	dureeCLI := time.Since(debutCLI)

	if dureeCLI >= 150*time.Millisecond {
		t.Fatalf("durée CLI = %v, aucune pause ne doit être appliquée par InitialiserSimulation", dureeCLI)
	}
}

func TestServeurValideEtAppliqueIntervalleInitial(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	cfg := configurationHTTP(t)
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}

	for _, requete := range []string{"-1", "abc", "", "1001"} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs="+requete, "application/json", bytes.NewReader(donnees))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("tickIntervalMs=%q: statut = %d, attendu 400", requete, reponse.StatusCode)
		}
	}

	debutZero := time.Now()
	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=0", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("tickIntervalMs=0: statut = %d, attendu 202", reponse.StatusCode)
	}
	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats := lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 3 || resultats[2].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats inattendus pour intervalle 0: %d", len(resultats))
	}
	if duree := time.Since(debutZero); duree >= 150*time.Millisecond {
		t.Fatalf("durée avec tickIntervalMs=0 = %v, attendue < 150ms", duree)
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=80", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("tickIntervalMs=80: statut = %d, attendu 202", reponse.StatusCode)
	}
	evenements, err = serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats = lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 3 || resultats[2].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats inattendus pour intervalle 80: %d", len(resultats))
	}

	cfgUnTick := cfg
	cfgUnTick.MaxTicks = 1
	donneesUnTick, err := json.Marshal(cfgUnTick)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=1000", "application/json", bytes.NewReader(donneesUnTick))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("tickIntervalMs=1000: statut = %d, attendu 202", reponse.StatusCode)
	}
	evenements, err = serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats = lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 2 || resultats[1].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats inattendus pour intervalle 1000: %d", len(resultats))
	}
}

func TestServeurModifieVitesseEnCoursEtRejetteRequetesInvalides(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/speed", "application/json", strings.NewReader(`{"tickIntervalMs":100}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	for _, corps := range []string{
		`{`,
		`{}`,
		`{"tickIntervalMs":null}`,
		`{"tickIntervalMs":-1}`,
		`{"tickIntervalMs":1001}`,
		`{"tickIntervalMs":100,"inconnu":1}`,
		`{"tickIntervalMs":100}{"tickIntervalMs":200}`,
	} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/speed", "application/json", strings.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("corps %s: statut = %d, attendu 400", corps, reponse.StatusCode)
		}
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 4
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=200", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	for _, valeur := range []int64{1000, 50, 0} {
		corps, _ := json.Marshal(map[string]int64{"tickIntervalMs": valeur})
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/speed", "application/json", bytes.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		var resultat map[string]int64
		if err := json.NewDecoder(reponse.Body).Decode(&resultat); err != nil {
			reponse.Body.Close()
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusOK || resultat["tickIntervalMs"] != valeur {
			t.Fatalf("modification vers %d: statut=%d, corps=%v", valeur, reponse.StatusCode, resultat)
		}
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats := lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 5 || resultats[4].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats finaux inattendus: %d", len(resultats))
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/speed", "application/json", strings.NewReader(`{"tickIntervalMs":100}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}

func TestServeurModifieModeInfoBoardEnCoursEtRejetteRequetesInvalides(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/infoboard", "application/json", strings.NewReader(`{"mode":"delayed"}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	for _, corps := range []string{
		`{`,
		`{}`,
		`{"mode":null}`,
		`{"mode":""}`,
		`{"mode":"inconnu"}`,
		`{"mode":"delayed","inconnu":1}`,
		`{"mode":"delayed"}{"mode":"noisy"}`,
	} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/infoboard", "application/json", strings.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("corps %s: statut = %d, attendu 400", corps, reponse.StatusCode)
		}
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 4
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=200", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	for _, mode := range []string{"delayed", "noisy", "relayed", "perfect"} {
		corps, _ := json.Marshal(map[string]string{"mode": mode})
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/infoboard", "application/json", bytes.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		var resultat map[string]string
		if err := json.NewDecoder(reponse.Body).Decode(&resultat); err != nil {
			reponse.Body.Close()
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusOK || resultat["mode"] != mode {
			t.Fatalf("modification vers %s: statut=%d, corps=%v", mode, reponse.StatusCode, resultat)
		}
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats := lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 5 || resultats[4].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats finaux inattendus: %d", len(resultats))
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/infoboard", "application/json", strings.NewReader(`{"mode":"delayed"}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}

func TestServeurAjouteUneVoitureEnCoursDeSimulation(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/cars", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 4
	cfg.Cars.Count = 1
	cfg.Cars.Strategy = ""
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=200", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/cars", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	var resultat map[string]string
	if err := json.NewDecoder(reponse.Body).Decode(&resultat); err != nil {
		reponse.Body.Close()
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted || resultat["status"] != "queued" {
		t.Fatalf("ajout voiture: statut=%d, corps=%v", reponse.StatusCode, resultat)
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	resultats := lireSSE(t, evenements.Body)
	evenements.Body.Close()
	if len(resultats) != 5 || resultats[4].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats finaux inattendus: %d", len(resultats))
	}

	voitures := resultats[4].Snapshot.Cars
	if len(voitures) != 2 {
		t.Fatalf("nombre de voitures final = %d, attendu 2", len(voitures))
	}
	if voitures[1].ID != "car-2" ||
		voitures[1].BatteryCapacityKWh != cfg.Cars.MaxBatteryKWh ||
		voitures[1].Strategy != "cheapest" ||
		voitures[1].OriginNodeID == "" ||
		voitures[1].DestinationNodeID == "" {
		t.Fatalf("voiture ajoutée inattendue: %+v", voitures[1])
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/cars", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}

func supprimerVoitureHTTP(t *testing.T, client *http.Client, url, id string) *http.Response {
	t.Helper()
	requete, err := http.NewRequest(http.MethodDelete, url+"/api/simulation/cars/"+id, nil)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err := client.Do(requete)
	if err != nil {
		t.Fatal(err)
	}
	return reponse
}

func TestServeurSupprimeUneVoitureEtRejetteLesCasInvalides(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	preflight, err := http.NewRequest(http.MethodOptions, serveur.URL+"/api/simulation/cars/car-1", nil)
	if err != nil {
		t.Fatal(err)
	}
	preflight.Header.Set("Origin", "http://localhost:5173")
	reponse, err := serveur.Client().Do(preflight)
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if !strings.Contains(reponse.Header.Get("Access-Control-Allow-Methods"), "DELETE") {
		t.Fatalf("CORS Allow-Methods = %q, DELETE attendu", reponse.Header.Get("Access-Control-Allow-Methods"))
	}

	for _, id := range []string{"car-0", "car--1", "car-01", "car-abc", "1"} {
		reponse := supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, id)
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("id %q = %d, attendu 400", id, reponse.StatusCode)
		}
	}

	reponse = supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, "car-1")
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 4
	cfg.Cars.Count = 2
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=150", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer evenements.Body.Close()

	var resultats []backend.ResultatBackend
	suppressionEnvoyee := false
	scanner := bufio.NewScanner(evenements.Body)
	for scanner.Scan() {
		if !strings.HasPrefix(scanner.Text(), "data: ") {
			continue
		}
		var resultat backend.ResultatBackend
		if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &resultat); err != nil {
			t.Fatal(err)
		}
		resultats = append(resultats, resultat)

		if !suppressionEnvoyee {
			suppressionEnvoyee = true
			inconnue := supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, "car-99")
			inconnue.Body.Close()
			if inconnue.StatusCode != http.StatusNotFound {
				t.Fatalf("voiture inconnue = %d, attendu 404", inconnue.StatusCode)
			}

			suppression := supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, "car-1")
			var corps map[string]string
			if err := json.NewDecoder(suppression.Body).Decode(&corps); err != nil {
				suppression.Body.Close()
				t.Fatal(err)
			}
			suppression.Body.Close()
			if suppression.StatusCode != http.StatusAccepted || corps["status"] != "queued" {
				t.Fatalf("suppression car-1: statut=%d, corps=%v", suppression.StatusCode, corps)
			}
		}
	}
	if err := scanner.Err(); err != nil {
		t.Fatal(err)
	}

	if len(resultats) != 5 || resultats[4].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("résultats finaux inattendus: %d", len(resultats))
	}
	voitures := resultats[4].Snapshot.Cars
	if len(voitures) != 1 || voitures[0].ID != "car-2" {
		t.Fatalf("voitures finales = %+v, uniquement car-2 attendue", voitures)
	}

	reponse = supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, "car-2")
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}

func TestServeurRefuseSuppressionVoitureEnFileOuEnCharge(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 12
	cfg.Map.Width = 2
	cfg.Map.Height = 1
	cfg.Map.StationPositions = [][2]int{{0, 0}}
	cfg.Cars.Count = 2
	cfg.Cars.InitialBattery = 0.1
	cfg.Cars.BatteryThreshold = 0.9
	cfg.Stations.PumpsPerStation = 1
	cfg.Stations.PumpPowerKW = 5

	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=100", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer evenements.Body.Close()

	fileTestee := false
	chargeTestee := false
	scanner := bufio.NewScanner(evenements.Body)
	for scanner.Scan() {
		if !strings.HasPrefix(scanner.Text(), "data: ") {
			continue
		}
		var resultat backend.ResultatBackend
		if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &resultat); err != nil {
			t.Fatal(err)
		}
		if resultat.Snapshot.Simulation.Status == api.StatusCompleted {
			continue
		}
		for _, voiture := range resultat.Snapshot.Cars {
			if !fileTestee && voiture.Status == api.CarQueued {
				rep := supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, voiture.ID)
				rep.Body.Close()
				if rep.StatusCode != http.StatusConflict {
					t.Fatalf("suppression en file (%s) = %d, attendu 409", voiture.ID, rep.StatusCode)
				}
				fileTestee = true
			}
			if !chargeTestee && voiture.Status == api.CarCharging {
				rep := supprimerVoitureHTTP(t, serveur.Client(), serveur.URL, voiture.ID)
				rep.Body.Close()
				if rep.StatusCode != http.StatusConflict {
					t.Fatalf("suppression en charge (%s) = %d, attendu 409", voiture.ID, rep.StatusCode)
				}
				chargeTestee = true
			}
		}
	}
	if err := scanner.Err(); err != nil {
		t.Fatal(err)
	}
	if !fileTestee || !chargeTestee {
		t.Fatalf("états non observés: fileTestee=%v, chargeTestee=%v", fileTestee, chargeTestee)
	}
}

func TestServeurMetEnPanneEtRepareUneStation(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	for _, id := range []string{"station-0", "station--1", "station-01", "station-abc", "1"} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/"+id+"/breakdown", "application/json", strings.NewReader(`{"broken":true}`))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("id %q = %d, attendu 400", id, reponse.StatusCode)
		}
	}

	for _, corps := range []string{
		`{`,
		`{}`,
		`{"broken":null}`,
		`{"broken":"true"}`,
		`{"broken":true,"inconnu":1}`,
		`{"broken":true}{"broken":false}`,
	} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-1/breakdown", "application/json", strings.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("corps %s = %d, attendu 400", corps, reponse.StatusCode)
		}
	}

	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-1/breakdown", "application/json", strings.NewReader(`{"broken":true}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 6
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=150", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer evenements.Body.Close()

	panneEnvoyee := false
	panneObservee := false
	reparationEnvoyee := false
	reparationObservee := false

	scanner := bufio.NewScanner(evenements.Body)
	for scanner.Scan() {
		if !strings.HasPrefix(scanner.Text(), "data: ") {
			continue
		}
		var resultat backend.ResultatBackend
		if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &resultat); err != nil {
			t.Fatal(err)
		}
		if resultat.Snapshot.Simulation.Status == api.StatusCompleted {
			continue
		}

		var statutStation string
		for _, st := range resultat.Snapshot.Stations {
			if st.ID == "station-1" {
				statutStation = st.Status
				break
			}
		}

		if !panneEnvoyee {
			panneEnvoyee = true
			inconnue, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-99/breakdown", "application/json", strings.NewReader(`{"broken":true}`))
			if err != nil {
				t.Fatal(err)
			}
			inconnue.Body.Close()
			if inconnue.StatusCode != http.StatusNotFound {
				t.Fatalf("station inconnue = %d, attendu 404", inconnue.StatusCode)
			}

			rep, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-1/breakdown", "application/json", strings.NewReader(`{"broken":true}`))
			if err != nil {
				t.Fatal(err)
			}
			var corps map[string]string
			if err := json.NewDecoder(rep.Body).Decode(&corps); err != nil {
				rep.Body.Close()
				t.Fatal(err)
			}
			rep.Body.Close()
			if rep.StatusCode != http.StatusAccepted || corps["status"] != "queued" {
				t.Fatalf("mise en panne: statut=%d, corps=%v", rep.StatusCode, corps)
			}
		} else if !panneObservee && statutStation == "out_of_service" {
			panneObservee = true
			reparationEnvoyee = true
			rep, err := serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-1/breakdown", "application/json", strings.NewReader(`{"broken":false}`))
			if err != nil {
				t.Fatal(err)
			}
			var corps map[string]string
			if err := json.NewDecoder(rep.Body).Decode(&corps); err != nil {
				rep.Body.Close()
				t.Fatal(err)
			}
			rep.Body.Close()
			if rep.StatusCode != http.StatusAccepted || corps["status"] != "queued" {
				t.Fatalf("réparation: statut=%d, corps=%v", rep.StatusCode, corps)
			}
		} else if reparationEnvoyee && !reparationObservee && statutStation == "operational" {
			reparationObservee = true
		}
	}
	if err := scanner.Err(); err != nil {
		t.Fatal(err)
	}
	if !panneObservee || !reparationObservee {
		t.Fatalf("états non observés: panneObservee=%v, reparationObservee=%v", panneObservee, reparationObservee)
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/stations/station-1/breakdown", "application/json", strings.NewReader(`{"broken":true}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}

func TestServeurCoupeEtRetablitUneArete(t *testing.T) {
	serveur := httptest.NewServer(backend.NouveauServeur().Handler())
	defer serveur.Close()

	for _, corps := range []string{
		`{`,
		`{}`,
		`{"fromNodeId":"node-0","toNodeId":"node-1"}`,
		`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":null}`,
		`{"fromNodeId":null,"toNodeId":"node-1","disabled":true}`,
		`{"fromNodeId":"node-0","toNodeId":null,"disabled":true}`,
		`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":"true"}`,
		`{"fromNodeId":"node--1","toNodeId":"node-1","disabled":true}`,
		`{"fromNodeId":"node-01","toNodeId":"node-1","disabled":true}`,
		`{"fromNodeId":"node-0","toNodeId":"node-abc","disabled":true}`,
		`{"fromNodeId":"0","toNodeId":"node-1","disabled":true}`,
		`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":true,"inconnu":1}`,
		`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":true}{"fromNodeId":"node-0","toNodeId":"node-1","disabled":false}`,
	} {
		reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(corps))
		if err != nil {
			t.Fatal(err)
		}
		reponse.Body.Close()
		if reponse.StatusCode != http.StatusBadRequest {
			t.Fatalf("corps %s = %d, attendu 400", corps, reponse.StatusCode)
		}
	}

	reponse, err := serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":true}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusNotFound {
		t.Fatalf("sans simulation = %d, attendu 404", reponse.StatusCode)
	}

	cfg := configurationHTTP(t)
	cfg.MaxTicks = 6
	donnees, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation?tickIntervalMs=150", "application/json", bytes.NewReader(donnees))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusAccepted {
		t.Fatalf("démarrage = %d, attendu 202", reponse.StatusCode)
	}

	evenements, err := serveur.Client().Get(serveur.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer evenements.Body.Close()

	coupureEnvoyee := false
	coupureObservee := false
	retablissementEnvoye := false
	retablissementObserve := false

	scanner := bufio.NewScanner(evenements.Body)
	for scanner.Scan() {
		if !strings.HasPrefix(scanner.Text(), "data: ") {
			continue
		}
		var resultat backend.ResultatBackend
		if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &resultat); err != nil {
			t.Fatal(err)
		}
		if resultat.Snapshot.Simulation.Status == api.StatusCompleted {
			continue
		}

		areteCoupee := false
		for _, edge := range resultat.Snapshot.DisabledEdges {
			if edge.FromNodeID == "node-0" && edge.ToNodeID == "node-1" {
				areteCoupee = true
				break
			}
		}

		if !coupureEnvoyee {
			coupureEnvoyee = true
			for _, corps := range []string{
				`{"fromNodeId":"node-0","toNodeId":"node-999","disabled":true}`,
				`{"fromNodeId":"node-0","toNodeId":"node-11","disabled":true}`,
			} {
				rep, err := serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(corps))
				if err != nil {
					t.Fatal(err)
				}
				rep.Body.Close()
				if rep.StatusCode != http.StatusNotFound {
					t.Fatalf("arête inexistante %s = %d, attendu 404", corps, rep.StatusCode)
				}
			}

			rep, err := serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(`{"fromNodeId":"node-1","toNodeId":"node-0","disabled":true}`))
			if err != nil {
				t.Fatal(err)
			}
			var corps map[string]string
			if err := json.NewDecoder(rep.Body).Decode(&corps); err != nil {
				rep.Body.Close()
				t.Fatal(err)
			}
			rep.Body.Close()
			if rep.StatusCode != http.StatusAccepted || corps["status"] != "queued" {
				t.Fatalf("coupure arête: statut=%d, corps=%v", rep.StatusCode, corps)
			}
		} else if !coupureObservee && areteCoupee {
			coupureObservee = true
			retablissementEnvoye = true
			rep, err := serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":false}`))
			if err != nil {
				t.Fatal(err)
			}
			var corps map[string]string
			if err := json.NewDecoder(rep.Body).Decode(&corps); err != nil {
				rep.Body.Close()
				t.Fatal(err)
			}
			rep.Body.Close()
			if rep.StatusCode != http.StatusAccepted || corps["status"] != "queued" {
				t.Fatalf("rétablissement arête: statut=%d, corps=%v", rep.StatusCode, corps)
			}
		} else if retablissementEnvoye && !retablissementObserve && len(resultat.Snapshot.DisabledEdges) == 0 {
			retablissementObserve = true
		}
	}
	if err := scanner.Err(); err != nil {
		t.Fatal(err)
	}
	if !coupureObservee || !retablissementObserve {
		t.Fatalf("états non observés: coupureObservee=%v, retablissementObserve=%v", coupureObservee, retablissementObserve)
	}

	reponse, err = serveur.Client().Post(serveur.URL+"/api/simulation/edges", "application/json", strings.NewReader(`{"fromNodeId":"node-0","toNodeId":"node-1","disabled":true}`))
	if err != nil {
		t.Fatal(err)
	}
	reponse.Body.Close()
	if reponse.StatusCode != http.StatusConflict {
		t.Fatalf("après fin = %d, attendu 409", reponse.StatusCode)
	}
}
