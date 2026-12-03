// Package main : convertisseur de données OSM brutes vers un format simplifié
// de graphe noeuds+arêtes utilisable par la simulation.
//
// Lecture : data/compiegne_raw.json (sortie Overpass en JSON OSM)
// Écriture : data/compiegne.json (notre format simplifié)
//
// Lancement : go run ./cmd/osm2map
// Avec chemins custom : go run ./cmd/osm2map input.json output.json
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"os"
	"sort"
)

// --- Types d'entrée (format Overpass OSM JSON) ---

type OSMElement struct {
	Type  string            `json:"type"`
	ID    int64             `json:"id"`
	Lat   float64           `json:"lat,omitempty"`   // seulement pour les nodes
	Lon   float64           `json:"lon,omitempty"`   // seulement pour les nodes
	Nodes []int64           `json:"nodes,omitempty"` // seulement pour les ways (liste d'OSM IDs)
	Tags  map[string]string `json:"tags,omitempty"`
}

type OSMData struct {
	Elements []OSMElement `json:"elements"`
}

// --- Types de sortie (notre format simplifié) ---

type MapNode struct {
	ID    int     `json:"id"`     // ID séquentiel interne (0, 1, 2, ...)
	OSMID int64   `json:"osm_id"` // ID OSM d'origine (pour debug)
	Lat   float64 `json:"lat"`
	Lon   float64 `json:"lon"`
}

type MapEdge struct {
	From    int     `json:"from"`
	To      int     `json:"to"`
	LengthM float64 `json:"length_m"`
	OneWay  bool    `json:"oneway,omitempty"` // true = arête uniquement de From à To
	Name    string  `json:"name,omitempty"`
}

type MapData struct {
	Nodes []MapNode `json:"nodes"`
	Edges []MapEdge `json:"edges"`
}

// haversine renvoie la distance en mètres entre deux points (lat, lon) en degrés.
// Formule standard pour la distance orthodromique sur une sphère terrestre.
func haversine(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusM = 6371000.0
	toRad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat := toRad(lat2 - lat1)
	dLon := toRad(lon2 - lon1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(toRad(lat1))*math.Cos(toRad(lat2))*math.Sin(dLon/2)*math.Sin(dLon/2)
	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
	return earthRadiusM * c
}

// Interprète le tag oneway d'une route OSM, traite aussi les ronds-points junction=roundabout (convention OSM)
// Retourne (isOneway, reverse) reverse=true signifie que le sens de circulation est l'inverse de l'ordre des noeuds
func parseOneway(tags map[string]string) (bool, bool) {
	switch tags["oneway"] {
	case "yes", "true", "1":
		return true, false
	case "-1", "reverse":
		return true, true
	}
	if tags["junction"] == "roundabout" || tags["junction"] == "circular" {
		return true, false
	}
	return false, false
}

func main() {
	inputPath := "data/compiegne_raw.json"
	outputPath := "data/compiegne.json"
	if len(os.Args) > 1 {
		inputPath = os.Args[1]
	}
	if len(os.Args) > 2 {
		outputPath = os.Args[2]
	}

	fmt.Printf("Lecture de %s\n", inputPath)
	data, err := os.ReadFile(inputPath)
	if err != nil {
		log.Fatalf("Lecture %s: %v", inputPath, err)
	}

	var osm OSMData
	if err := json.Unmarshal(data, &osm); err != nil {
		log.Fatalf("Parse JSON: %v", err)
	}

	// Séparation : d'un côté les noeuds (avec leurs coordonnées), de l'autre les ways
	osmNodes := make(map[int64]OSMElement)
	var ways []OSMElement
	for _, el := range osm.Elements {
		switch el.Type {
		case "node":
			osmNodes[el.ID] = el
		case "way":
			if len(el.Nodes) >= 2 {
				ways = append(ways, el)
			}
		}
	}
	// Tri des ways par ID OSM pour avoir le déterministe
	sort.Slice(ways, func(i, j int) bool { return ways[i].ID < ways[j].ID })
	fmt.Printf("OSM parsé : %d noeuds, %d chemins valides\n", len(osmNodes), len(ways))

	// Identification des noeuds vraiment référencés par au moins un way qu'on garde.
	// Un noeud OSM orphelin (pas référencé) est inutile pour notre simu.
	usedOSMNodes := make(map[int64]bool)
	for _, way := range ways {
		for _, nid := range way.Nodes {
			usedOSMNodes[nid] = true
		}
	}

	// Tri des OSM IDs utilisés pour numérotage déterministe (map Go ordre aléatoire)
	sortedOSMIDs := make([]int64, 0, len(usedOSMNodes))
	for id := range usedOSMNodes {
		sortedOSMIDs = append(sortedOSMIDs, id)
	}
	sort.Slice(sortedOSMIDs, func(i, j int) bool { return sortedOSMIDs[i] < sortedOSMIDs[j] })

	// Renumérotation : OSM ID (int64, gros chiffres) -> ID interne séquentiel (0, 1, 2, ...)
	// Avantages : IDs contigus pour indexer des slices, plus compact, lisible.
	osmToLocal := make(map[int64]int)
	var nodes []MapNode
	for _, osmID := range sortedOSMIDs {
		osmNode, ok := osmNodes[osmID]
		if !ok {
			// Ref vers un noeud qu'on n'a pas récupéré (coupure au bord de la bbox)
			continue
		}
		localID := len(nodes)
		osmToLocal[osmID] = localID
		nodes = append(nodes, MapNode{
			ID:    localID,
			OSMID: osmID,
			Lat:   osmNode.Lat,
			Lon:   osmNode.Lon,
		})
	}
	fmt.Printf("Noeuds retenus (avec coordonnées valides) : %d\n", len(nodes))

	// Agrégation par paire non-ordonnée, on recense pour chaque paire a,b
	// si on a vu la direction a→b (forward), b→a (backward) et/ou bidirectionnel
	type pairInfo struct {
		hasForward  bool
		hasBackward bool
		hasBi       bool
		length      float64
		name        string
	}
	pairs := make(map[[2]int]*pairInfo)

	reverseInt64 := func(in []int64) []int64 {
		out := make([]int64, len(in))
		for i, v := range in {
			out[len(in)-1-i] = v
		}
		return out
	}

	for _, way := range ways {
		name := way.Tags["name"]
		isOneway, reverse := parseOneway(way.Tags)
		wayNodes := way.Nodes
		if reverse {
			wayNodes = reverseInt64(wayNodes)
		}
		for i := 0; i < len(wayNodes)-1; i++ {
			from, ok1 := osmToLocal[wayNodes[i]]
			to, ok2 := osmToLocal[wayNodes[i+1]]
			if !ok1 || !ok2 || from == to {
				continue
			}
			a, b := from, to
			if a > b {
				a, b = b, a
			}
			key := [2]int{a, b}
			p, ok := pairs[key]
			if !ok {
				p = &pairInfo{
					length: haversine(nodes[a].Lat, nodes[a].Lon, nodes[b].Lat, nodes[b].Lon),
					name:   name,
				}
				pairs[key] = p
			}
			if isOneway {
				if from == a {
					p.hasForward = true
				} else {
					p.hasBackward = true
				}
			} else {
				p.hasBi = true
			}
		}
	}

	// Décision par paire : bidirectionnel l'emporte, et deux sens uniques opposés équivalent à un bidirectionnel
	edges := make([]MapEdge, 0, len(pairs))
	for key, p := range pairs {
		a, b := key[0], key[1]
		switch {
		case p.hasBi, p.hasForward && p.hasBackward:
			edges = append(edges, MapEdge{From: a, To: b, LengthM: p.length, OneWay: false, Name: p.name})
		case p.hasForward:
			edges = append(edges, MapEdge{From: a, To: b, LengthM: p.length, OneWay: true, Name: p.name})
		case p.hasBackward:
			edges = append(edges, MapEdge{From: b, To: a, LengthM: p.length, OneWay: true, Name: p.name})
		}
	}

	// Tri des arêtes pour déterminisme
	sort.Slice(edges, func(i, j int) bool {
		if edges[i].From != edges[j].From {
			return edges[i].From < edges[j].From
		}
		return edges[i].To < edges[j].To
	})

	// Stats pour vérifier que ça a l'air correct
	var totalLenM float64
	var minLen, maxLen float64 = math.Inf(1), 0
	var nOneway int
	for _, e := range edges {
		totalLenM += e.LengthM
		if e.LengthM < minLen {
			minLen = e.LengthM
		}
		if e.LengthM > maxLen {
			maxLen = e.LengthM
		}
		if e.OneWay {
			nOneway++
		}
	}
	fmt.Printf("Arêtes créées : %d (dont %d en sens unique)\n", len(edges), nOneway)
	fmt.Printf("Longueur totale : %.2f km, moyenne %.1f m, min/max %.1f / %.1f m\n",
		totalLenM/1000, totalLenM/float64(len(edges)), minLen, maxLen)

	// Vérification de connectivité : BFS depuis le noeud 0 en respectant les sens.
	adj := make([][]int, len(nodes))
	for _, e := range edges {
		adj[e.From] = append(adj[e.From], e.To)
		if !e.OneWay {
			adj[e.To] = append(adj[e.To], e.From)
		}
	}
	visited := make([]bool, len(nodes))
	queue := []int{0}
	visited[0] = true
	reachable := 1
	for len(queue) > 0 {
		u := queue[0]
		queue = queue[1:]
		for _, v := range adj[u] {
			if !visited[v] {
				visited[v] = true
				reachable++
				queue = append(queue, v)
			}
		}
	}
	coverage := float64(reachable) * 100 / float64(len(nodes))
	fmt.Printf("Connectivité depuis noeud 0 : %d/%d atteints (%.1f%%)\n", reachable, len(nodes), coverage)
	if coverage < 80 {
		fmt.Printf("Connectivité faible ! Un sens unique a peut-être créé une poche inaccessible.\n")
	}

	// Sérialisation + écriture
	out := MapData{Nodes: nodes, Edges: edges}
	buf, err := json.MarshalIndent(out, "", "  ")
	if err != nil {
		log.Fatalf("Serialize JSON: %v", err)
	}
	if err := os.WriteFile(outputPath, buf, 0644); err != nil {
		log.Fatalf("Écriture %s: %v", outputPath, err)
	}
	fmt.Printf("Écrit dans %s (%.1f Ko)\n", outputPath, float64(len(buf))/1024)
}
