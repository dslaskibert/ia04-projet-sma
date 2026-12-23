// Package compiegne implémente environment.Map pour un graphe réel basé
// sur des données OpenStreetMap converties par cmd/osm2map

// Les noeuds portent leurs coordonnées GPS (lat/lon) ainsi qu'une projection locale X/Y en mètres (pour la viz et la cohérence avec GridMap)
// Les stations sont placées au noeud le plus proche de chaque position GPS donnée à la construction
package compiegne

import (
	"container/heap"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"os"

	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// Vérification à la compilation que CompiegneMap satisfait bien l'interface.
var _ environment.Map = (*CompiegneMap)(nil)

// Format du fichier JSON de cmd/osm2map
type rawMap struct {
	Nodes []rawNode `json:"nodes"`
	Edges []rawEdge `json:"edges"`
}

type rawNode struct {
	ID    int     `json:"id"`
	OSMID int64   `json:"osm_id"`
	Lat   float64 `json:"lat"`
	Lon   float64 `json:"lon"`
}

type rawEdge struct {
	From    int     `json:"from"`
	To      int     `json:"to"`
	LengthM float64 `json:"length_m"`
	OneWay  bool    `json:"oneway,omitempty"`
	Name    string  `json:"name,omitempty"`
}

// Node et Edge
type compiegneNode struct {
	id        types.NodeID
	osmID     int64
	lat, lon  float64
	position  types.Position
	isStation bool
}

func (n *compiegneNode) ID() types.NodeID {
	return n.id
}

func (n *compiegneNode) Position() types.Position {
	return n.position
}

func (n *compiegneNode) IsStation() bool {
	return n.isStation
}

type compiegneEdge struct {
	from, to types.NodeID
	length   float64
	oneWay   bool
	disabled bool // coupée
}

func (e *compiegneEdge) From() types.NodeID {
	return e.from
}

func (e *compiegneEdge) To() types.NodeID {
	return e.to
}

func (e *compiegneEdge) Length() float64 {
	return e.length
}

func (e *compiegneEdge) IsOneWay() bool {
	return e.oneWay
}

// CompiegneMap
type CompiegneMap struct {
	nodes     []compiegneNode
	adjacency [][]*compiegneEdge
	stations  []types.NodeID

	// IDs des noeuds dans la plus grosse composante fortement connexe ("zone circulable" où toute origine/destination est atteignable dans les deux sens)
	// Les origines/destinations des voitures sont tirées ici pour éviter les blocages dans les culs-de-sac à sens unique.
	mainSCC []types.NodeID
}

// Codée avec l'IA, NewCompiegneMap charge le graphe depuis jsonPath et place les stations
// au noeud le plus proche de chaque position GPS donnée
func NewCompiegneMap(jsonPath string, stationLatLons [][2]float64) (*CompiegneMap, error) {
	data, err := os.ReadFile(jsonPath)
	if err != nil {
		return nil, fmt.Errorf("lecture %s: %w", jsonPath, err)
	}

	var raw rawMap
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("parse JSON %s: %w", jsonPath, err)
	}

	nNodes := len(raw.Nodes)
	if nNodes == 0 {
		return nil, fmt.Errorf("aucun noeud dans %s", jsonPath)
	}

	// Projection équirectangulaire centrée sur le barycentre des noeuds
	// Pour un rayon ~2 km autour de Compiègne c'est précis à quelques cm
	var latSum, lonSum float64
	for _, n := range raw.Nodes {
		latSum += n.Lat
		lonSum += n.Lon
	}
	centerLat := latSum / float64(nNodes)
	centerLon := lonSum / float64(nNodes)

	nodes := make([]compiegneNode, nNodes)
	for _, n := range raw.Nodes {
		x, y := project(n.Lat, n.Lon, centerLat, centerLon)
		nodes[n.ID] = compiegneNode{
			id:       types.NodeID(n.ID),
			osmID:    n.OSMID,
			lat:      n.Lat,
			lon:      n.Lon,
			position: types.Position{X: x, Y: y},
		}
	}

	// Adjacence : toujours From vers To, mais To vers From seulement si l'arête n'est pas en sens unique
	adjacency := make([][]*compiegneEdge, nNodes)
	for _, e := range raw.Edges {
		if e.From < 0 || e.From >= nNodes || e.To < 0 || e.To >= nNodes {
			continue
		}
		adjacency[e.From] = append(adjacency[e.From], &compiegneEdge{
			from:   types.NodeID(e.From),
			to:     types.NodeID(e.To),
			length: e.LengthM,
			oneWay: e.OneWay,
		})
		if !e.OneWay {
			adjacency[e.To] = append(adjacency[e.To], &compiegneEdge{
				from:   types.NodeID(e.To),
				to:     types.NodeID(e.From),
				length: e.LengthM,
				oneWay: false,
			})
		}
	}

	m := &CompiegneMap{nodes: nodes, adjacency: adjacency}

	// Précalcul de la SCC principale (zone circulable sans blocage)
	m.mainSCC = m.computeMainSCC()
	fmt.Printf("CompiegneMap : SCC principale = %d/%d noeuds (%.1f%%)\n",
		len(m.mainSCC), len(m.nodes), float64(len(m.mainSCC))*100/float64(len(m.nodes)))

	// Snap des stations sur le noeud GPS le plus proche
	stations := make([]types.NodeID, 0, len(stationLatLons))
	for _, latLon := range stationLatLons {
		nearest := m.nearestNodeByGPSInSCC(latLon[0], latLon[1])
		m.nodes[nearest].isStation = true
		stations = append(stations, types.NodeID(nearest))
	}
	m.stations = stations

	return m, nil
}

// trouve la plus grosse composante fortement connexe du graphe en testant quelques noeuds "ancres" uniformément répartis
// Pour chacun on calcule SCC(v) = {u : v peut atteindre u ET u peut atteindre v} via BFS forward + BFS backward, et on garde la plus grosse
// Sur un réseau routier typique, dès le 1er ou 2e ancre on tombe sur la SCC principale.
func (m *CompiegneMap) computeMainSCC() []types.NodeID {
	n := len(m.nodes)
	if n == 0 {
		return nil
	}

	// Graphe transposé (adjacence inverse), construit une fois
	reverseAdj := make([][]int, n)
	for u := 0; u < n; u++ {
		for _, e := range m.adjacency[u] {
			v := int(e.To())
			reverseAdj[v] = append(reverseAdj[v], u)
		}
	}

	// 5 ancres uniformément réparties
	anchors := []int{0, n / 4, n / 2, 3 * n / 4, n - 1}
	bestSCC := []types.NodeID{}
	for _, start := range anchors {
		if start < 0 || start >= n {
			continue
		}
		forward := make([]bool, n)
		queue := []int{start}
		forward[start] = true
		for len(queue) > 0 {
			u := queue[0]
			queue = queue[1:]
			for _, e := range m.adjacency[u] {
				v := int(e.To())
				if !forward[v] {
					forward[v] = true
					queue = append(queue, v)
				}
			}
		}
		backward := make([]bool, n)
		queue = []int{start}
		backward[start] = true
		for len(queue) > 0 {
			u := queue[0]
			queue = queue[1:]
			for _, v := range reverseAdj[u] {
				if !backward[v] {
					backward[v] = true
					queue = append(queue, v)
				}
			}
		}
		scc := make([]types.NodeID, 0, n)
		for i := 0; i < n; i++ {
			if forward[i] && backward[i] {
				scc = append(scc, types.NodeID(i))
			}
		}
		if len(scc) > len(bestSCC) {
			bestSCC = scc
		}
	}
	return bestSCC
}

func project(lat, lon, lat0, lon0 float64) (x, y float64) {
	const earthRadiusM = 6371000.0
	const degToRad = math.Pi / 180
	x = (lon - lon0) * degToRad * earthRadiusM * math.Cos(lat0*degToRad)
	y = (lat - lat0) * degToRad * earthRadiusM
	return x, y
}

// nearestNodeByGPS cherche le noeud le plus proche d'une position GPS, en O(n)
func (m *CompiegneMap) nearestNodeByGPS(lat, lon float64) int {
	bestID := 0
	bestDist := math.Inf(1)
	for i := range m.nodes {
		d := haversineM(m.nodes[i].lat, m.nodes[i].lon, lat, lon)
		if d < bestDist {
			bestDist = d
			bestID = i
		}
	}
	return bestID
}

// cherche le noeud le plus proche d'une position GPS, restreint à la SCC principale
// garantit que les stations sont toujours dans une zone circulable
func (m *CompiegneMap) nearestNodeByGPSInSCC(lat, lon float64) int {
	bestID := -1
	bestDist := math.Inf(1)
	for _, id := range m.mainSCC {
		i := int(id)
		d := haversineM(m.nodes[i].lat, m.nodes[i].lon, lat, lon)
		if d < bestDist {
			bestDist = d
			bestID = i
		}
	}
	if bestID < 0 {
		return m.nearestNodeByGPS(lat, lon)
	}
	return bestID
}

func haversineM(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusM = 6371000.0
	toRad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat := toRad(lat2 - lat1)
	dLon := toRad(lon2 - lon1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(toRad(lat1))*math.Cos(toRad(lat2))*math.Sin(dLon/2)*math.Sin(dLon/2)
	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
	return earthRadiusM * c
}

// implémentation de environment.Map
func (m *CompiegneMap) NodeCount() int {
	return len(m.nodes)
}

func (m *CompiegneMap) NodeByID(id types.NodeID) (environment.Node, error) {
	idx := int(id)
	if idx < 0 || idx >= len(m.nodes) {
		return nil, fmt.Errorf("node with ID %v not found", id)
	}
	return &m.nodes[idx], nil
}

func (m *CompiegneMap) Edges(from types.NodeID) []environment.Edge {
	idx := int(from)
	if idx < 0 || idx >= len(m.adjacency) {
		return nil
	}
	out := make([]environment.Edge, 0, len(m.adjacency[idx]))
	for _, e := range m.adjacency[idx] {
		if e.disabled {
			continue
		}
		out = append(out, e)
	}
	return out
}

// Couper / Rétablir l'arête (from, to)
func (m *CompiegneMap) SetEdgeDisabled(from, to types.NodeID, disabled bool) bool {
	found := false
	if int(from) >= 0 && int(from) < len(m.adjacency) {
		for _, e := range m.adjacency[from] {
			if e.to == to {
				e.disabled = disabled
				found = true
			}
		}
	}
	if int(to) >= 0 && int(to) < len(m.adjacency) {
		for _, e := range m.adjacency[to] {
			if e.to == from {
				e.disabled = disabled
				found = true
			}
		}
	}
	return found
}

func (m *CompiegneMap) Stations() []types.NodeID {
	return m.stations
}

// Dijkstra (même algo que GridMap)
type pqItem struct {
	id       types.NodeID
	distance float64
}

type priorityQueue []*pqItem

func (pq priorityQueue) Len() int {
	return len(pq)
}

func (pq priorityQueue) Less(i, j int) bool {
	return pq[i].distance < pq[j].distance
}

func (pq priorityQueue) Swap(i, j int) {
	pq[i], pq[j] = pq[j], pq[i]
}

func (pq *priorityQueue) Push(x any) {
	*pq = append(*pq, x.(*pqItem))
}

func (pq *priorityQueue) Pop() any {
	old := *pq
	n := len(old)
	item := old[n-1]
	old[n-1] = nil
	*pq = old[:n-1]
	return item
}

func (m *CompiegneMap) ShortestPath(from types.NodeID, to types.NodeID) ([]types.NodeID, float64, error) {
	n := len(m.nodes)
	if int(from) < 0 || int(from) >= n {
		return nil, 0, fmt.Errorf("invalid origin node: %v", from)
	}
	if int(to) < 0 || int(to) >= n {
		return nil, 0, fmt.Errorf("invalid destination node: %v", to)
	}
	if from == to {
		return []types.NodeID{from}, 0, nil
	}

	distances := make([]float64, n)
	predecessors := make([]types.NodeID, n)
	for i := range n {
		distances[i] = math.Inf(1)
		predecessors[i] = types.NodeID(-1)
	}
	distances[int(from)] = 0

	pq := make(priorityQueue, 0)
	heap.Push(&pq, &pqItem{id: from, distance: 0})

	for pq.Len() > 0 {
		current := heap.Pop(&pq).(*pqItem)
		u := current.id
		uIndex := int(u)

		if current.distance > distances[uIndex] {
			continue
		}
		if u == to {
			break
		}

		// Dijkstra ne regarde que les arêtes sortantes : les sens uniques sont donc respectés automatiquement (pas de retour arrière possible)
		for _, edge := range m.adjacency[uIndex] {
			if edge.disabled {
				continue
			}
			v := edge.To()
			vIndex := int(v)
			weight := edge.Length()
			if weight < 0 || math.IsNaN(weight) || math.IsInf(weight, 0) {
				return nil, 0, fmt.Errorf("invalid edge weight from %v to %v", u, v)
			}
			newDistance := distances[uIndex] + weight
			if newDistance < distances[vIndex] {
				distances[vIndex] = newDistance
				predecessors[vIndex] = u
				heap.Push(&pq, &pqItem{id: v, distance: newDistance})
			}
		}
	}

	if math.IsInf(distances[int(to)], 1) {
		return nil, 0, fmt.Errorf("no path found between %v and %v", from, to)
	}

	path := make([]types.NodeID, 0)
	current := to
	for current != from {
		path = append(path, current)
		current = predecessors[int(current)]
		if current < 0 {
			return nil, 0, fmt.Errorf("failed to reconstruct path")
		}
	}
	path = append(path, from)

	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}

	return path, distances[int(to)], nil
}

// pioche uniquement dans la SCC principale pour garantir que toute destination est atteignable depuis toute origine
// pour éviter les voitures coincées dans des culs-de-sac à sens unique
func (m *CompiegneMap) RandomOriginDestination(rng *rand.Rand) (origin types.NodeID, destination types.NodeID) {
	pool := m.mainSCC
	if len(pool) < 2 {
		// Fallback défensif : si on n'a pas de SCC exploitable, on retombe sur tous les noeuds
		pool = make([]types.NodeID, len(m.nodes))
		for i := range m.nodes {
			pool[i] = types.NodeID(i)
		}
	}
	start := pool[rng.Intn(len(pool))]
	finish := pool[rng.Intn(len(pool))]
	for finish == start {
		finish = pool[rng.Intn(len(pool))]
	}
	return start, finish
}

func (m *CompiegneMap) AllNodes() []environment.Node {
	result := make([]environment.Node, len(m.nodes))
	for i := range m.nodes {
		result[i] = &m.nodes[i]
	}
	return result
}

// AllEdges retourne chaque arête une seule fois :
// - arête bidirectionnelle : la représentation canonique (from < to)
// - arête en sens unique : telle quelle (elle n'a pas de doublon dans l'adjacency)
func (m *CompiegneMap) AllEdges() []environment.Edge {
	edges := make([]environment.Edge, 0)
	for i := range m.adjacency {
		for _, e := range m.adjacency[i] {
			if e.oneWay {
				edges = append(edges, e)
			} else if e.From() < e.To() {
				edges = append(edges, e)
			}
		}
	}
	return edges
}
