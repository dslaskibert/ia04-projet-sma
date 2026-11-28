package compiegne

import (
	"math/rand"
	"testing"
)

func TestLoadCompiegne(t *testing.T) {
	// Chemin relatif au package de test = racine du repo
	m, err := NewCompiegneMap("../../data/compiegne.json", [][2]float64{
		{49.4178, 2.8258}, // Place de l'Hôtel de Ville (approx)
		{49.4195, 2.8300}, // vers les quais (approx)
	})
	if err != nil {
		t.Fatalf("NewCompiegneMap: %v", err)
	}

	if m.NodeCount() != 2111 {
		t.Errorf("NodeCount = %d, attendu 2111", m.NodeCount())
	}

	if len(m.Stations()) != 2 {
		t.Errorf("Stations = %d, attendu 2", len(m.Stations()))
	}

	t.Logf("Stations snappées : %v", m.Stations())

	// Dijkstra entre deux noeuds aléatoires
	rng := rand.New(rand.NewSource(42))
	orig, dest := m.RandomOriginDestination(rng)
	path, dist, err := m.ShortestPath(orig, dest)
	if err != nil {
		t.Logf("Pas de chemin entre %d et %d : %v", orig, dest, err)
	} else {
		t.Logf("Chemin de %d à %d : %d noeuds, %.1f m", orig, dest, len(path), dist)
	}
}
