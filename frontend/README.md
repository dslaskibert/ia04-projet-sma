# Frontend — Simulation IA04 (Véhicules électriques et bornes de recharge)

Interface web React + TypeScript pour le projet multi-agents **IA04** (UTC), destinée à visualiser et piloter la simulation Go d'un réseau urbain de bornes de recharge.

> État actuel (**étape 09 — graphiques et résultats**) : page **Résultats** complète et statique (graphiques SVG natifs sans animation ni dépendance supplémentaire) exploitant l'historique unifié `ResultatBackend` : résumé provisoire/final et indicateurs cumulés, 8 courbes temporelles en lignes droites (états, batteries, occupation, files, temps, distances), comparaison entre stations (5 diagrammes en barres + tableau triable des 14 indicateurs), comparaison entre véhicules (recherche + tableau triable des 7 indicateurs) et sélecteur d'évolution individuelle d'un véhicule ou d'une station. Aucune connexion HTTP/SSE en direct (étape 10).

## Technologies utilisées

- **React** et **React DOM**
- **TypeScript** (mode strict)
- **Vite** (serveur de développement et build de production)
- **npm** (gestion des dépendances)
- **ESLint** (`eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`)
- **Vitest** (tests unitaires)
- **CSS conventionnel**

## Prérequis

- **Node.js** 24.x (validé avec Node.js `24.18.0`)
- **npm** 12.x (validé avec npm `12.0.1`)

## Installation des dépendances

Depuis le répertoire `frontend/` :

```bash
npm install
```

## Commandes disponibles

Depuis le répertoire `frontend/` :

- **Lancer en développement :**
  ```bash
  npm run dev
  ```
- **Vérifier les types TypeScript :**
  ```bash
  npm run typecheck
  ```
- **Exécuter le linter (ESLint) :**
  ```bash
  npm run lint
  ```
- **Exécuter les tests (Vitest) :**
  ```bash
  npm run test
  ```
- **Construire le build de production :**
  ```bash
  npm run build
  ```
- **Prévisualiser le build de production :**
  ```bash
  npm run preview
  ```

## Organisation du code

```text
frontend/
├── index.html
├── package.json
├── package-lock.json
├── eslint.config.js
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts
├── README.md
└── src/
    ├── assets/
    │   └── fonts/gitlab-sans/    # Police GitLab Sans (WOFF2 + licence OFL-1.1)
    ├── components/
    │   ├── charts/               # Graphiques SVG statiques sans animation (SimpleLineChart, SimpleBarChart)
    │   ├── config/               # Sections du formulaire de configuration (général, carte, véhicules, stations, réseau, tableau d'info)
    │   ├── results/              # Sections de la page Résultats (résumé, comparaison stations/véhicules, évolution individuelle)
    │   ├── CarInspector.tsx      # Panneau d'inspection individuelle d'un véhicule (7 indicateurs backend)
    │   ├── CumulativeStatsSection.tsx # Section réutilisable des 11 statistiques cumulées (StatistiquesCumulees)
    │   ├── Header.tsx            # En-tête et identification du projet
    │   ├── HistoryNavigationBar.tsx # Barre de navigation temporelle dans l'historique des ticks
    │   ├── InspectorPanel.tsx    # Orchestration de l'inspection (véhicule, station, état absent)
    │   ├── InstantaneousStatsSection.tsx # Section réutilisable des 19 statistiques instantanées (Statistiques)
    │   ├── Legend.tsx            # Légende des 6 états des véhicules
    │   ├── MapCanvas.tsx         # Composant Canvas 2D réutilisable (zoom, pan, survol, sélection)
    │   ├── MapPanel.tsx          # Panneau carte, contrôles cartographiques et légende
    │   ├── Navigation.tsx        # Navigation entre les trois pages principales
    │   ├── navigationItems.ts    # Définition des pages et entrées de navigation
    │   ├── SimulationToolbar.tsx # Barre de contrôles et informations d'exécution
    │   ├── StationInspector.tsx  # Panneau d'inspection individuelle d'une station (14 indicateurs backend)
    │   ├── StatsPanel.tsx        # Panneau latéral à onglets (Instantanées / Cumulées)
    │   └── carStatusMeta.ts      # Libellés et couleurs des statuts de véhicules
    ├── pages/
    │   ├── SimulationPage.tsx    # Page Simulation
    │   ├── ConfigurationPage.tsx # Page Configuration (formulaire complet et validation locale)
    │   └── ResultsPage.tsx       # Page Résultats (résumé, graphiques SVG statiques, tableaux et évolution individuelle)
    ├── services/
    │   └── simulationStream.ts   # Service SSE paramétrable (EventSource, validation JSON ResultatBackend, isolation)
    ├── utils/
    │   ├── agentInspection.ts    # Sélection, résolution dans les snapshots et formatage d'inspection
    │   ├── agentLayout.ts        # Positionnement visuel, associations bornes/files, orientation et hit targets
    │   ├── agentRenderer.ts      # Rendu Canvas 2D des véhicules et stations (avec survol et sélection)
    │   ├── agents.test.ts        # Tests des agents, associations, lecture et compatibilité
    │   ├── inspection.test.tsx   # Tests de détection, clic/glisser, inspection et statistiques backend
    │   ├── reception.test.tsx    # Tests d'historique, ticks répétés, navigation temporelle et service SSE
    │   ├── results.test.tsx      # Tests des séries temporelles, tris, recherche, évolution individuelle et page Résultats
    │   ├── resultsData.ts        # Extraction pure des séries temporelles, comparaisons et évolutions individuelles
    │   ├── configPresets.ts      # Scénarios prédéfinis dérivés de configs/*.yaml
    │   ├── configConversions.ts  # Conversions pourcentages <-> fractions sans bornage silencieux
    │   ├── validateConfig.ts     # Validation locale alignée sur config/config.go
    │   ├── config.test.ts        # Tests des presets, conversions et validations
    │   ├── mapGeometry.ts        # Bornes, indexation O(1), caméra et conversions monde <-> Canvas
    │   ├── mapLoader.ts          # Chargement dynamique des fixtures et générateur temporaire de grille
    │   ├── mapRenderer.ts        # Rendu Canvas 2D des voies (Path2D mis en cache)
    │   ├── map.test.ts           # Tests de géométrie, caméra, fixtures et génération de grille
    │   ├── simulationHistory.ts  # Historique ordonné, déduplication des ticks répétés et navigation temporelle
    │   ├── snapshotPlayback.ts   # Chargement dynamique des ResultatBackend de démo et compatibilité
    │   ├── statistics.test.tsx   # Tests des 51 indicateurs, formatage français et synchronisation historique
    │   └── statsFormatting.ts    # Formatage numérique français et unités (kWh, km, min, %, €, €/kWh)
    ├── hooks/
    │   ├── useDemoMap.ts         # Chargement à la demande et mise en cache des cartes de démonstration
    │   └── useSimulationResults.ts # Hook unifié (démonstration locale + flux backend SSE + historique partagé)
    ├── mocks/
    │   ├── contracts.fixture.ts  # Fixtures statiques de développement et de test
    │   ├── maps/                 # Fixtures MapDefinition réelles exportées depuis cmd/simulation
    │   └── demos/                # Séquences réelles de ResultatBackend produites par backend.ConsommerSnapshots
    ├── styles/
    │   ├── fonts.css             # Déclarations @font-face (GitLab Sans locale)
    │   ├── tokens.css            # Variables CSS (palette, typographie, dimensions V4)
    │   └── app.css               # Styles globaux et mise en page conventionnelle
    ├── types/
    │   ├── snapshot.ts           # Contrats issus de api/types.go (SimulationSnapshot, agents, métriques)
    │   ├── map.ts                # Contrats de carte (MapDefinition, MapNode, MapEdge), indépendants des snapshots
    │   ├── backend.ts            # Contrats issus de backend/ (ResultatBackend, Statistiques, StatistiquesCumulees, StatistiquesVoiture, StatistiquesStation)
    │   ├── config.ts             # Contrats issus de config/config.go (Config et sous-structures)
    │   ├── index.ts              # Point d'entrée unique des types
    │   └── contracts.test.ts     # Tests de cohérence des contrats et fixtures
    ├── App.tsx                   # Orchestration simple de la navigation
    ├── App.test.tsx              # Tests de structure visuelle et de navigation
    └── main.tsx                  # Point de montage React
```

## Origine et régénération des fixtures cartographiques

Les trois fixtures stockées dans `src/mocks/maps/` (`minimal.map.json`, `compiegne-center.map.json`, `compiegne-large.map.json`) sont issues directement de `simu.MapDefinition()` via le mécanisme existant dans `cmd/simulation/main.go` (option `-snapshots=true`, écriture de `snapshots/map.json`), puis compactées sans aucune modification des données.

Les données géographiques des deux cartes de Compiègne proviennent d'**OpenStreetMap** (licence **ODbL 1.0**, `© Contributeurs OpenStreetMap`, https://www.openstreetmap.org/copyright), mentionnée discrètement dans l'interface lors de l'affichage de ces deux cartes.

Les séquences de démonstration dans `src/mocks/demos/` (`minimal.results.json`, `experience.results.json`, `compiegne-large.results.json`) contiennent des résultats complets `ResultatBackend` obtenus en passant les snapshots réels du moteur Go directement dans `backend.ConsommerSnapshots` (branche `feat/backend`), sans modification des valeurs produites ni duplication des snapshots. Pour éviter de versionner plusieurs dizaines de mégaoctets, les séquences de Compiègne correspondent aux 25 premiers ticks réels (+ résultat terminal `completed`), tout en conservant l'intégralité de la flotte et des stations des scénarios d'origine (80 véhicules / 4 stations et 150 véhicules / 8 stations).

Pour les régénérer depuis la racine du dépôt :

```bash
go run ./cmd/simulation -config configs/minimal.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/minimal.map.json

go run ./cmd/simulation -config configs/experience.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/compiegne-center.map.json

go run ./cmd/simulation -config configs/compiegne_large.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/compiegne-large.map.json
```

## Références aux contrats Go

Les types TypeScript sont directement dérivés des structures Go existantes dans le projet :

- **Snapshots et carte** : `api/types.go`, `simulation/snapshot.go`, `simulation/simulator.go` (et la spécification de référence `Struct_GO_IA04.pdf`).
  - `MapDefinition` reste séparé de `SimulationSnapshot`, conformément au contrat : la géométrie est chargée indépendamment des snapshots périodiques.
  - Les coordonnées de `MapNode` (`x`, `y`) sont exprimées en mètres dans le référentiel local de la carte (`GridMap` ou projection équirectangulaire pour `CompiegneMap`).
  - Les longueurs d'arêtes (`MapEdge.lengthKm`) et distances (`CarState.distanceKm`) sont en kilomètres ; les énergies en `kWh` ; les puissances en `kW` ; les prix en `€/kWh` ; les durées en minutes simulées (1 tick = 1 minute).
- **Statistiques et sortie backend** : `backend/snapshots.go`, `backend/statistiques.go`, `backend/statistiques_cumulees.go`, `backend/statistiques_voitures.go` et `backend/statistiques_stations.go` (branche `feat/backend`).
  - Les 51 indicateurs répartis dans `ResultatBackend` (`Statistiques`, `StatistiquesCumulees`, `StatistiquesVoitures`, `StatistiquesStations`) correspondent exactement aux structures Go, sans indicateur inventé.
- **Configuration** : `config/config.go` et scénarios de référence dans `configs/` (`minimal.yaml`, `experience.yaml`, `compiegne_large.yaml`).

## Points en attente pour la sérialisation et l'intégration future

Plusieurs décisions techniques devront être confirmées avec le backend Go avant l'intégration complète du cycle de simulation (étape 10) :

1. **Absence de tags `json` sur `ResultatBackend` et les structs de statistiques (`backend/*.go`)** :
   - Sans tags `json:"..."`, `encoding/json` en Go sérialise leurs champs exportés en **PascalCase** (`Snapshot`, `Statistiques`, `StatistiquesCumulees`, `StatistiquesVoitures`, `StatistiquesStations`, `NombreVoitures`, etc.).
   - Les types TypeScript dans `src/types/backend.ts` et le validateur `src/services/simulationStream.ts` reflètent ce comportement effectif. Si des tags `json` en `camelCase` sont ajoutés côté backend, ils devront être alignés conjointement.
2. **Tags uniquement YAML sur `config.Config` (`config/config.go`)** :
   - `config/config.go` ne possède que des tags `yaml:"..."` en `snake_case` et aucun tag `json:"..."`.
   - En Go, `encoding/json` ne lit pas les tags YAML : une sérialisation/désérialisation JSON directe utilise les noms des champs Go (PascalCase) et ne reconnaît pas les clés `snake_case` (comme `max_ticks`).
   - Les types dans `src/types/config.ts` utilisent donc les noms de champs Go actuels et documentent en commentaire la clé YAML correspondante. Il faudra convenir d'un contrat JSON explicite (ajout de tags `json` dans `config/config.go` ou DTO dédié) avant d'envoyer une configuration par HTTP.
3. **Endpoints HTTP et protocole SSE à confirmer avec le backend** :
   - La branche `feat/backend` communique actuellement par channels Go (`Simu.Snapshots()` -> `backend.ConsommerSnapshots` -> `backend.ConsommerResultatsFrontend`) et n'expose pas encore de serveur HTTP/SSE.
   - Restent à définir côté backend : les URL des routes (démarrage/arrêt, récupération de `MapDefinition`, flux SSE), le nom d'événement SSE (`message` par défaut ou nom personnalisé), la gestion éventuelle d'identifiants de session/simulation, le format exact de fermeture de flux et la configuration CORS.
   - Le service `src/services/simulationStream.ts` accepte donc ces paramètres de manière injectable sans coder d'URL fictive en dur.
4. **Cas limites et divergences mineures côté moteur/backend** :
   - `simulation/simulator.go` démarre les ticks à `1` (pas de snapshot pour le tick `0`), fige `MapVersion` à `"v1"` et `MapEdge.Directed` à `false` (même lorsque `compiegne.go` connaît les sens uniques `oneWay`).
   - Le moteur émet un snapshot final `completed` sur le même numéro de tick que le dernier snapshot `running` ; l'historique frontend (`src/utils/simulationHistory.ts`) met à jour ce tick sans le dupliquer tout en distinguant le nombre de messages reçus du nombre de ticks uniques/exécutés.
   - `SimulationStatus` ne publie activement que `"running"` et `"completed"` (`idle`, `paused`, `stopped` sont commentés dans `api/types.go`).
   - Le calcul de `AverageTravelTimeMin` et `TotalEnergyConsumedKWh` dans `simulation/snapshot.go` diffère partiellement de la description du PDF (moyenne sur tous les véhicules ayant `TravelTimeMin > 0` plutôt que les seuls arrivés ; énergie consommée approximée par `BatteryCapacityKWh - BatteryKWh`).
