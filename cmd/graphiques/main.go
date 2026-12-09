// Génère les graphes du rapport à partir des CSV dans resultats/
// Usage : go run ./cmd/graphiques
package main

import (
	"encoding/csv"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"github.com/wcharczuk/go-chart/v2"
	"github.com/wcharczuk/go-chart/v2/drawing"
)

const (
	dossierResultats = "resultats"
	dossierGraphes   = "resultats/graphes"
)

type Ligne struct {
	Strategie  string
	Mode       string
	Prix       string
	Attente    float64
	EcartFiles float64
	FileMax    float64
	PicKW      float64
	Recharges  float64
}

var couleurMode = map[string]drawing.Color{
	"nearest": drawing.ColorFromHex("9ca3af"),
	"perfect": drawing.ColorFromHex("22c55e"),
	"noisy":   drawing.ColorFromHex("eab308"),
	"delayed": drawing.ColorFromHex("f97316"),
	"relayed": drawing.ColorFromHex("ef4444"),
}

var ordreMode = []string{"perfect", "noisy", "delayed", "relayed"}

func parseFloat(s string) float64 {
	s = strings.ReplaceAll(s, ",", ".")
	v, _ := strconv.ParseFloat(s, 64)
	return v
}

func chargerMoyennes(chemin string) []Ligne {
	f, err := os.Open(chemin)
	if err != nil {
		log.Fatalf("Ouverture %s : %v", chemin, err)
	}
	defer f.Close()
	r := csv.NewReader(f)
	r.Comma = ';'
	r.LazyQuotes = true
	if _, err := r.Read(); err != nil {
		log.Fatalf("Lecture en-tête %s : %v", chemin, err)
	}
	var lignes []Ligne
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			log.Fatalf("Lecture %s : %v", chemin, err)
		}
		lignes = append(lignes, Ligne{
			Strategie:  rec[0],
			Mode:       rec[1],
			Prix:       rec[2],
			Recharges:  parseFloat(rec[3]),
			Attente:    parseFloat(rec[4]),
			FileMax:    parseFloat(rec[6]),
			EcartFiles: parseFloat(rec[7]),
			PicKW:      parseFloat(rec[10]),
		})
	}
	return lignes
}

func filtrer(lignes []Ligne, strategie, mode, prix string) *Ligne {
	for _, l := range lignes {
		if l.Strategie == strategie && l.Mode == mode && l.Prix == prix {
			lcopy := l
			return &lcopy
		}
	}
	return nil
}

// force l'axe Y à partir de 0 (ou d'une valeur min donnée) avec un peu de marge au max
func rangeY(bars []chart.Value, min float64) *chart.ContinuousRange {
	max := min
	for _, b := range bars {
		if b.Value > max {
			max = b.Value
		}
	}
	return &chart.ContinuousRange{Min: min, Max: max * 1.1}
}

func rendreBar(g chart.BarChart, fichier string) {
	chemin := filepath.Join(dossierGraphes, fichier)
	f, err := os.Create(chemin)
	if err != nil {
		log.Fatalf("Création %s : %v", chemin, err)
	}
	defer f.Close()
	if err := g.Render(chart.PNG, f); err != nil {
		log.Fatalf("Rendu %s : %v", chemin, err)
	}
	fmt.Printf("  → %s\n", chemin)
}

func graphParMode(lignes []Ligne, strategie, prix, titre, nomY, fichier string, valeur func(Ligne) float64) {
	bars := []chart.Value{}
	if b := filtrer(lignes, "nearest", "perfect", prix); b != nil {
		bars = append(bars, chart.Value{
			Value: valeur(*b), Label: "sans info",
			Style: chart.Style{FillColor: couleurMode["nearest"], StrokeColor: couleurMode["nearest"]},
		})
	}
	for _, m := range ordreMode {
		l := filtrer(lignes, strategie, m, prix)
		if l == nil {
			continue
		}
		bars = append(bars, chart.Value{
			Value: valeur(*l), Label: m,
			Style: chart.Style{FillColor: couleurMode[m], StrokeColor: couleurMode[m]},
		})
	}
	g := chart.BarChart{
		Title:      titre,
		TitleStyle: chart.Style{FontSize: 13},
		Height:     500,
		Width:      800,
		BarWidth:   90,
		Background: chart.Style{Padding: chart.Box{Top: 40, Bottom: 40, Left: 20, Right: 20}},
		YAxis: chart.YAxis{
			Name:  nomY,
			Range: rangeY(bars, 0),
		},
		Bars: bars,
	}
	rendreBar(g, fichier)
}

var couleurPrix = map[string]drawing.Color{
	"fixed":       drawing.ColorFromHex("9ca3af"),
	"congestion":  drawing.ColorFromHex("3b82f6"),
	"tatonnement": drawing.ColorFromHex("a855f7"),
}

var nomPrix = map[string]string{"fixed": "prix fixe", "congestion": "congestion", "tatonnement": "tâtonnement"}

// attente pour chaque politique de prix, pour une stratégie et un mode d'info.
// yMax donné pour pouvoir comparer deux graphes entre eux
func graphParPrix(lignes []Ligne, strategie, mode, titre, fichier string, yMax float64) {
	bars := []chart.Value{}
	for _, p := range []string{"fixed", "congestion", "tatonnement"} {
		l := filtrer(lignes, strategie, mode, p)
		if l == nil {
			continue
		}
		bars = append(bars, chart.Value{
			Value: l.Attente, Label: nomPrix[p],
			Style: chart.Style{FillColor: couleurPrix[p], StrokeColor: couleurPrix[p]},
		})
	}
	g := chart.BarChart{
		Title:      titre,
		TitleStyle: chart.Style{FontSize: 13},
		Height:     500,
		Width:      800,
		BarWidth:   120,
		Background: chart.Style{Padding: chart.Box{Top: 40, Bottom: 40, Left: 20, Right: 20}},
		YAxis: chart.YAxis{
			Name:  "Attente moyenne (min)",
			Range: &chart.ContinuousRange{Min: 0, Max: yMax},
		},
		Bars: bars,
	}
	rendreBar(g, fichier)
}

// courbes des files de chaque station, avec Y max commun pour comparer les modes.
func serieFiles(chemin, titre, fichier string, yMax float64) {
	f, err := os.Open(chemin)
	if err != nil {
		log.Fatalf("Ouverture %s : %v", chemin, err)
	}
	defer f.Close()
	r := csv.NewReader(f)
	entete, err := r.Read()
	if err != nil {
		log.Fatalf("Lecture en-tête %s : %v", chemin, err)
	}

	cols := map[string]int{}
	for i, c := range entete {
		if strings.HasPrefix(c, "file_s") {
			cols[c] = i
		}
	}
	var noms []string
	for c := range cols {
		noms = append(noms, c)
	}
	sort.Strings(noms)

	tickCol := 0
	for i, c := range entete {
		if c == "tick" {
			tickCol = i
		}
	}

	var ticks []float64
	valeurs := map[string][]float64{}
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			log.Fatalf("Lecture %s : %v", chemin, err)
		}
		t, _ := strconv.ParseFloat(rec[tickCol], 64)
		ticks = append(ticks, t)
		for _, nom := range noms {
			valeurs[nom] = append(valeurs[nom], parseFloat(rec[cols[nom]]))
		}
	}

	couleurs := []drawing.Color{
		drawing.ColorFromHex("3b82f6"),
		drawing.ColorFromHex("22c55e"),
		drawing.ColorFromHex("f97316"),
		drawing.ColorFromHex("a855f7"),
	}

	var series []chart.Series
	for i, nom := range noms {
		series = append(series, chart.ContinuousSeries{
			Name:    "Station " + strings.TrimPrefix(nom, "file_s"),
			XValues: ticks,
			YValues: valeurs[nom],
			Style: chart.Style{
				StrokeColor: couleurs[i%len(couleurs)],
				StrokeWidth: 2,
			},
		})
	}

	g := chart.Chart{
		Title:      titre,
		TitleStyle: chart.Style{FontSize: 13},
		Height:     500,
		Width:      900,
		Background: chart.Style{Padding: chart.Box{Top: 40, Bottom: 40, Left: 20, Right: 20}},
		XAxis:      chart.XAxis{Name: "Tick (minute depuis 7h)"},
		YAxis: chart.YAxis{
			Name:  "Taille de la file",
			Range: &chart.ContinuousRange{Min: 0, Max: yMax},
		},
		Series: series,
	}
	g.Elements = []chart.Renderable{chart.Legend(&g)}

	chemin = filepath.Join(dossierGraphes, fichier)
	out, err := os.Create(chemin)
	if err != nil {
		log.Fatalf("Création %s : %v", chemin, err)
	}
	defer out.Close()
	if err := g.Render(chart.PNG, out); err != nil {
		log.Fatalf("Rendu %s : %v", chemin, err)
	}
	fmt.Printf("  → %s\n", chemin)
}

func main() {
	if err := os.MkdirAll(dossierGraphes, 0755); err != nil {
		log.Fatalf("Création %s : %v", dossierGraphes, err)
	}

	fmt.Println("Chargement des moyennes...")
	lignes := chargerMoyennes(filepath.Join(dossierResultats, "moyennes.csv"))
	fmt.Printf("  %d combinaisons chargées\n\n", len(lignes))

	attente := func(l Ligne) float64 { return l.Attente }
	ecart := func(l Ligne) float64 { return l.EcartFiles }
	pic := func(l Ligne) float64 { return l.PicKW }

	fmt.Println("Attente moyenne par mode d'info :")
	graphParMode(lignes, "shortest_queue", "fixed",
		"Attente moyenne par mode d'info (stratégie: file la plus courte, prix fixe)",
		"Attente moyenne (min)",
		"attente_shortest_queue_fixed.png", attente)
	graphParMode(lignes, "combined", "fixed",
		"Attente moyenne par mode d'info (stratégie: combinée, prix fixe)",
		"Attente moyenne (min)",
		"attente_combined_fixed.png", attente)
	graphParMode(lignes, "cheapest", "tatonnement",
		"Attente moyenne par mode d'info (stratégie: moins cher, prix tâtonnement)",
		"Attente moyenne (min)",
		"attente_cheapest_tatonnement.png", attente)

	// même échelle pour info parfaite et info en retard
	fmt.Println("Attente selon la politique de prix :")
	yMaxPrix := 0.0
	for _, l := range lignes {
		if l.Strategie == "cheapest" && (l.Mode == "perfect" || l.Mode == "delayed") && l.Attente > yMaxPrix {
			yMaxPrix = l.Attente
		}
	}
	graphParPrix(lignes, "cheapest", "perfect",
		"Attente selon la politique de prix (stratégie: moins cher, info parfaite)",
		"prix_cheapest_perfect.png", yMaxPrix*1.1)
	graphParPrix(lignes, "cheapest", "delayed",
		"Attente selon la politique de prix (stratégie: moins cher, info en retard)",
		"prix_cheapest_delayed.png", yMaxPrix*1.1)

	fmt.Println("Écart moyen entre files (signature du troupeau) :")
	graphParMode(lignes, "shortest_queue", "fixed",
		"Écart moyen entre les files (stratégie: file la plus courte, prix fixe)",
		"Écart moyen (voitures)",
		"ecart_shortest_queue_fixed.png", ecart)

	fmt.Println("Pic de puissance sur le réseau :")
	graphParMode(lignes, "shortest_queue", "fixed",
		"Pic de puissance consommée (stratégie: file la plus courte, prix fixe)",
		"Pic (kW)",
		"pic_shortest_queue_fixed.png", pic)

	// Y max commun = 12 pour que les 3 séries soient directement comparables visuellement
	fmt.Println("Séries temporelles des files :")
	serieFiles(filepath.Join(dossierResultats, "series_shortest_queue_perfect.csv"),
		"Tailles des files au cours du temps (info parfaite)",
		"series_perfect.png", 12)
	serieFiles(filepath.Join(dossierResultats, "series_shortest_queue_delayed.csv"),
		"Tailles des files au cours du temps (info en retard)",
		"series_delayed.png", 12)
	serieFiles(filepath.Join(dossierResultats, "series_shortest_queue_relayed.csv"),
		"Tailles des files au cours du temps (info relayée)",
		"series_relayed.png", 12)

	fmt.Println("\nGraphes générés dans", dossierGraphes)
}
