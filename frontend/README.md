# Frontend — Simulation IA04 (Véhicules électriques et bornes de recharge)

Interface web React + TypeScript pour le projet multi-agents **IA04** (UTC), destinée à visualiser et piloter la simulation Go d'un réseau urbain de bornes de recharge.

> État actuel (**étape 10 — intégration complète du cycle de simulation**) : le frontend est connecté au serveur HTTP/SSE Go (`POST /api/simulation`, `GET /api/map`, `GET /api/events`) sur `http://localhost:8080` par défaut (surchargeable via `VITE_BACKEND_URL`). L'utilisateur configure les paramètres (préréglages ou configuration personnalisée), lance la simulation réelle sur le moteur Go, reçoit la `MapDefinition` et le flux SSE des `ResultatBackend` en temps réel, consulte les 51 indicateurs, inspecte véhicules et stations, navigue dans l'historique et exploite les graphiques et tableaux de la page **Résultats**. Les contrôles de lecture/pause/vitesse/réinitialisation pilotent uniquement la visualisation locale de l'historique reçu sans interrompre le moteur Go ni le flux SSE.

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

## Exécution avec le backend Go

1. Démarrer le serveur HTTP/SSE Go (écoute par défaut sur `http://localhost:8080`) :
   ```bash
   go run ./cmd/serveur
   ```
2. Depuis le répertoire `frontend/`, démarrer l'interface React (port `5173`, autorisé par CORS) :
   ```bash
   npm run dev
   ```
3. Ouvrir `http://localhost:5173`, choisir ou personnaliser une configuration dans l'onglet **Configuration**, puis cliquer sur **Lancer la simulation**.

L'adresse du backend peut être modifiée sans changer le code via la variable d'environnement Vite `VITE_BACKEND_URL` (par défaut `http://localhost:8080`).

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
    │   ├── simulationApi.ts      # Client HTTP natif Fetch (POST /api/simulation, GET /api/map, URL /api/events)
    │   ├── simulationApi.test.ts # Tests du client HTTP et de la gestion des erreurs (400, 404, 409, 422, réseau)
    │   └── simulationStream.ts   # Service SSE natif EventSource (validation JSON ResultatBackend, isolation)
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
    │   └── useSimulationResults.ts # Hook unifié (cycle HTTP/SSE complet, historique partagé et visualisation locale)
    ├── mocks/
    │   ├── contracts.fixture.ts  # Fixtures statiques de test
    │   ├── maps/                 # Fixtures MapDefinition utilisées uniquement par les tests unitaires
    │   └── demos/                # Fixtures ResultatBackend utilisées uniquement par les tests unitaires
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

## Contrat HTTP/SSE intégré (étape 10)

Le frontend communique directement avec les trois routes exposées par `backend/serveur.go` (documentées dans `docs/integration_frontend.md`) :

1. **`POST /api/simulation`** : envoie `config.Config` en JSON **PascalCase** (`DisallowUnknownFields` côté Go) ; retourne `202 Accepted` (`{"status":"started"}`) ou une erreur JSON `{"error":"..."}` (`400`, `409`, `422`).
2. **`GET /api/map`** : retourne la `MapDefinition` réelle en JSON **camelCase** (`version`, `nodes`, `edges`).
3. **`GET /api/events`** : flux SSE standard (`text/event-stream`, événement `message`) émettant des `ResultatBackend` complets (`Snapshot` camelCase + 4 blocs statistiques PascalCase). Le flux se ferme automatiquement dès réception du statut `completed`. En cas de reconnexion sur la même exécution, l'historique complet est retransmis et dédupliqué par tick dans `src/utils/simulationHistory.ts`.

### Notes connues côté moteur/backend

- `simulation/simulator.go` démarre les ticks à `1`, fige `MapVersion` à `"v1"` et `MapEdge.Directed` à `false`.
- Le dernier tick est émis deux fois (`running` puis `completed`) ; l'historique remplace l'entrée correspondante sans dupliquer le tick.
- L'API ne propose pas de pause, d'arrêt ou de reprise distante du moteur : les boutons **Lire / Pause / Tick suivant / Réinitialiser / Vitesse** de la page **Simulation** contrôlent uniquement la visualisation locale de l'historique reçu.
- `TempsMoyenAttente` porte uniquement sur les sessions d'attente terminées aux stations (`sum(TotalWaitingMin) / sum(CompletedWaits)`), tandis que `TempsTotalAttente` additionne les attentes cumulées de tous les véhicules (y compris en cours).
