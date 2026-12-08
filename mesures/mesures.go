package mesures

import (
	"encoding/csv"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/dslaskibert/ia04-projet-sma/api"
)

// Mesures pour les expériences : on regarde le snapshot à chaque tick et à la fin
// on écrit une ligne dans un csv (une ligne = une simu)

// Mesures : ce qu'on garde pendant la simu
type Mesures struct {
	// pour savoir de quelle simu il s'agit dans le csv
	Scenario  string
	Mode      string
	Strategie string
	Prix      string
	Seed      int64
	StartHour int

	ticks       int
	sommeOccup  float64
	picKW       float64
	fileMax     int
	sommeEcart  float64 // écart entre la plus longue et la plus courte file, additionné sur les ticks
	dernierSnap api.SimulationSnapshot
	serie       *csv.Writer // nil si on veut pas le détail par tick
}

// SetSerie : écrit en plus les files, prix et puissance de chaque tick dans w
func (m *Mesures) SetSerie(w *csv.Writer) {
	m.serie = w
}

// puissance utilisée pendant le tick (réseau s'il y en a un, sinon bornes occupées)
func puissance(s api.SimulationSnapshot) float64 {
	if s.Electricity != nil {
		return s.Electricity.UsedPowerKW
	}
	total := 0.0
	for _, st := range s.Stations {
		for _, p := range st.Pumps {
			if p.Status == "occupied" {
				total += p.PowerKW
			}
		}
	}
	return total
}

// Observe : appelée par le moteur à la fin de chaque tick
func (m *Mesures) Observe(s api.SimulationSnapshot) {
	m.ticks++
	m.dernierSnap = s
	m.sommeOccup += s.Metrics.OccupationRate

	p := puissance(s)
	if p > m.picKW {
		m.picKW = p
	}

	if len(s.Stations) > 0 {
		min, max := len(s.Stations[0].QueueCarIDs), 0
		for _, st := range s.Stations {
			f := len(st.QueueCarIDs)
			if f > max {
				max = f
			}
			if f < min {
				min = f
			}
		}
		if max > m.fileMax {
			m.fileMax = max
		}
		// si les voitures vont toutes au même endroit, l'écart augmente
		m.sommeEcart += float64(max - min)
	}

	if m.serie != nil {
		m.ecrireTick(s, p)
	}
}

func (m *Mesures) ecrireTick(s api.SimulationSnapshot, p float64) {
	if s.Simulation.Tick == 1 {
		entete := []string{"tick", "heure", "puissance_kw", "occupation"}
		for _, st := range s.Stations {
			entete = append(entete, "file_s"+strings.TrimPrefix(st.ID, "station-"))
		}
		for _, st := range s.Stations {
			entete = append(entete, "prix_s"+strings.TrimPrefix(st.ID, "station-"))
		}
		m.serie.Write(entete)
	}
	minutes := m.StartHour*60 + int(s.Simulation.Tick) - 1 // tour 1 = start_hour pile
	ligne := []string{
		strconv.FormatInt(s.Simulation.Tick, 10),
		fmt.Sprintf("%02d:%02d", (minutes/60)%24, minutes%60),
		nombre(p),
		nombre(s.Metrics.OccupationRate),
	}
	for _, st := range s.Stations {
		ligne = append(ligne, strconv.Itoa(len(st.QueueCarIDs)))
	}
	for _, st := range s.Stations {
		ligne = append(ligne, nombre(st.PricePerKWh))
	}
	m.serie.Write(ligne)
}

var colonnes = []string{
	"scenario", "mode", "strategie", "prix", "seed", "voitures", "ticks",
	"recharges", "energie_kwh", "attente_moy_min", "en_file_fin", "file_max", "ecart_files_moy",
	"part_station_max", "occupation_moy", "pic_puissance_kw", "revenus_euros", "voitures_en_panne",
}

// ligne : résumé de la simu, avec les compteurs des stations au dernier tick
func (m *Mesures) ligne() []string {
	s := m.dernierSnap
	recharges, attentes, maxServies := 0, 0, 0
	energie, revenus := 0.0, 0.0
	var attenteMin int64
	for _, st := range s.Stations {
		recharges += st.ServedCars
		energie += st.EnergySoldKWh
		revenus += st.Revenue
		attenteMin += st.TotalWaitingMin
		attentes += st.CompletedWaits
		if st.ServedCars > maxServies {
			maxServies = st.ServedCars
		}
	}
	attenteMoy, partMax, ecartMoy, occupMoy := 0.0, 0.0, 0.0, 0.0
	if attentes > 0 {
		attenteMoy = float64(attenteMin) / float64(attentes)
	}
	if recharges > 0 {
		partMax = float64(maxServies) / float64(recharges)
	}
	if m.ticks > 0 {
		ecartMoy = m.sommeEcart / float64(m.ticks)
		occupMoy = m.sommeOccup / float64(m.ticks)
	}
	return []string{
		m.Scenario, m.Mode, m.Strategie, m.Prix, strconv.FormatInt(m.Seed, 10),
		strconv.Itoa(len(s.Cars)), strconv.Itoa(m.ticks),
		strconv.Itoa(recharges), nombre(energie), nombre(attenteMoy),
		strconv.Itoa(s.Metrics.QueuedCars), strconv.Itoa(m.fileMax), nombre(ecartMoy),
		nombre(partMax), nombre(occupMoy), nombre(m.picKW), nombre(revenus),
		strconv.Itoa(s.Metrics.StrandedCars),
	}
}

// AjouterResultat : ajoute la ligne de la simu à la fin du csv (l'en-tête seulement si le fichier existe pas)
func (m *Mesures) AjouterResultat(chemin string) error {
	_, err := os.Stat(chemin)
	nouveau := os.IsNotExist(err)
	f, err := os.OpenFile(chemin, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	defer f.Close()
	w := csv.NewWriter(f)
	if nouveau {
		w.Write(colonnes)
	}
	w.Write(m.ligne())
	w.Flush()
	return w.Error()
}

// Resume : pour l'afficher à la fin de la simu
func (m *Mesures) Resume() string {
	l := m.ligne()
	return fmt.Sprintf("Résumé : %s recharges, attente moyenne %s min, %s voitures encore en file, file max %s, écart moyen entre les files %s, pic %s kW",
		l[7], l[9], l[10], l[11], l[12], l[15])
}

func nombre(x float64) string {
	return strconv.FormatFloat(x, 'f', 2, 64)
}
