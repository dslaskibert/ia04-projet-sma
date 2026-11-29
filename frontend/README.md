# Frontend V1 — Visualisation de la simulation SMA (IA04)

Première version de l'interface web dédiée uniquement à la visualisation d'un état de simulation (`SimulationSnapshot`) et de sa carte associée (`MapDefinition`), à partir de fichiers JSON locaux.

Aucune logique de simulation ni communication réseau (backend, SSE, polling) n'est exécutée dans cette version.

## Structure des fichiers

- `src/App.jsx` : importe les fichiers JSON locaux, vérifie la cohérence de `mapVersion`, affiche l'état général de la simulation et transmet les données aux composants via des props.
- `src/data/snapshot.json` : exemple local de `SimulationSnapshot`.
- `src/data/map.json` : exemple local de `MapDefinition` compatible avec le snapshot.
- `src/components/SimulationMetrics.jsx` : indicateurs globaux (compteurs de véhicules, nombre de stations, temps d'attente moyen et taux d'occupation des bornes fonctionnelles).
- `src/components/SimulationMap.jsx` : graphe statique en SVG natif (arêtes, nœuds, stations et véhicules positionnés par identifiant de nœud, avec décalage visuel si plusieurs agents partagent un même nœud).
- `src/components/CarTable.jsx` : tableau des véhicules (identifiant, position, statut, batterie en %, destination, station cible, station actuelle, stratégie).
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

Il suffit de remplacer le contenu de `src/data/snapshot.json` et `src/data/map.json` par d'autres fichiers respectant le contrat `SIMULATION_SNAPSHOT_CONTRACT.md` (avec une version de carte identique entre `simulation.mapVersion` et `map.version`).
