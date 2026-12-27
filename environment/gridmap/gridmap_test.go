package gridmap

import (
	"testing"
)

// Couper une arête doit forcer Dijkstra à faire un détour, et la rétablir doit redonner le chemin direct.
func TestSetEdgeDisabledForceUnDetour(t *testing.T) {
	// Grille 3x3, arêtes de 100 m, ID = y*3 + x
	//  0 - 1 - 2
	//  |   |   |
	//  3 - 4 - 5
	//  |   |   |
	//  6 - 7 - 8
	m := NewGridMap(3, 3, 100, nil)

	// Chemin direct 0 -> 1 : une seule arête de 100 m
	path, dist, err := m.ShortestPath(0, 1)
	if err != nil {
		t.Fatalf("chemin 0->1 : %v", err)
	}
	if len(path) != 2 || dist != 100 {
		t.Fatalf("chemin direct = %v (%.0f m), attendu [0 1] et 100 m", path, dist)
	}

	// On coupe l'arête 0-1
	if !m.SetEdgeDisabled(0, 1, true) {
		t.Fatal("SetEdgeDisabled(0,1,true) a renvoyé false alors que l'arête existe")
	}

	// Le seul détour possible passe par 3 et 4 : 0 -> 3 -> 4 -> 1, soit 300 m
	path, dist, err = m.ShortestPath(0, 1)
	if err != nil {
		t.Fatalf("après coupure, chemin 0->1 : %v", err)
	}
	if dist != 300 {
		t.Fatalf("après coupure, distance = %.0f m, attendu 300 (détour par 3 et 4)", dist)
	}
	for i := 0; i < len(path)-1; i++ {
		if path[i] == 0 && path[i+1] == 1 {
			t.Fatalf("le chemin %v emprunte encore l'arête coupée", path)
		}
	}

	// La coupure vaut dans les deux sens
	if _, dist, _ = m.ShortestPath(1, 0); dist != 300 {
		t.Errorf("sens inverse : distance = %.0f m, attendu 300", dist)
	}

	// Rétablir redonne le chemin direct
	if !m.SetEdgeDisabled(0, 1, false) {
		t.Fatal("SetEdgeDisabled(0,1,false) a renvoyé false")
	}
	if _, dist, _ = m.ShortestPath(0, 1); dist != 100 {
		t.Errorf("après rétablissement, distance = %.0f m, attendu 100", dist)
	}

	// Deux noeuds non voisins : pas d'arête, la commande est refusée
	if m.SetEdgeDisabled(0, 8, true) {
		t.Error("SetEdgeDisabled sur deux noeuds non voisins devrait renvoyer false")
	}
}
