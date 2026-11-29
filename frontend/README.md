# Frontend — Démonstration dynamique de la simulation SMA (IA04)

Interface web React dédiée à la visualisation de la simulation multi-agent à partir d'une séquence locale de snapshots (`SimulationSnapshot`) et d'une définition de carte (`MapDefinition`).

Aucune logique de simulation ni communication réseau (backend, SSE, requêtes HTTP) n'est exécutée dans cette version : les contrôles agissent uniquement sur la lecture locale des snapshots.

## Structure des fichiers

- `src/App.jsx` : charge la séquence locale `snapshots.json` et la carte `map.json`, gère la lecture séquentielle (`useState`, `useEffect`, `setInterval`) et transmet le snapshot courant aux composants via des props.
- `src/data/map.json` : topologie en grille 3×3 (`grid-3x3-v1`, 9 nœuds et 12 arêtes).
- `src/data/snapshots.json` : 60 snapshots consécutifs complets (ticks `0` à `59`, soit 60 minutes simulées) avec 10 véhicules et 3 stations.
- `src/components/SimulationMap.jsx` : graphe en SVG natif (arêtes, nœuds, stations en losange, véhicules en carrés colorés) généré dynamiquement à partir des coordonnées du JSON.
- `src/components/SimulationMetrics.jsx` : indicateurs globaux (compteurs de véhicules, nombre de stations, temps d'attente moyen et taux d'occupation des bornes fonctionnelles).
- `src/components/CarTable.jsx` : tableau des véhicules (identifiant, position, statut, batterie, destination, station cible, station actuelle, stratégie).
- `src/components/StationTable.jsx` : tableau des stations (localisation, statut, prix, file d'attente, bornes occupées/disponibles, taux d'occupation, attente moyenne, véhicules branchés et en file).
- `src/styles.css` : mise en page minimaliste en CSS pur.

## Commandes

Depuis le dossier `frontend/` :

```sh
npm install
npm run dev
```

Pour générer le build de production :

```sh
npm run build
```

## Tester avec d'autres données

Il suffit de remplacer `src/data/map.json` et `src/data/snapshots.json` par d'autres fichiers respectant le contrat `SIMULATION_SNAPSHOT_CONTRACT.md` (avec `simulation.mapVersion` identique à `map.version`).
