# Frontend — Simulation IA04 (Véhicules électriques et bornes de recharge)

Interface web React + TypeScript pour le projet multi-agents **IA04** (UTC), permettant de configurer, lancer, piloter en temps réel et analyser la simulation Go d'un réseau urbain de bornes de recharge.

Le frontend communique avec le serveur HTTP/SSE Go (`backend/serveur.go`) sur `http://localhost:8080` par défaut (surchargeable via `VITE_BACKEND_URL`).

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

1. À la racine du dépôt, démarrer le serveur HTTP/SSE Go (écoute par défaut sur `http://localhost:8080`) :
   ```bash
   go run ./cmd/serveur
   ```
2. Dans un second terminal, depuis le répertoire `frontend/`, démarrer l'interface React (port `5173`, autorisé par CORS) :
   ```bash
   npm run dev
   ```
3. Ouvrir `http://localhost:5173`, choisir un scénario prédéfini ou personnaliser les paramètres dans l'onglet **Configuration**, puis cliquer sur **Lancer la simulation**.

L'adresse du backend peut être modifiée sans toucher au code via la variable d'environnement Vite `VITE_BACKEND_URL` (par défaut `http://localhost:8080`).

## Commandes disponibles

Depuis le répertoire `frontend/` :

- **Lancer en développement :** `npm run dev`
- **Vérifier les types TypeScript :** `npm run typecheck`
- **Exécuter le linter (ESLint) :** `npm run lint`
- **Exécuter les tests (Vitest) :** `npm run test`
- **Construire le build de production :** `npm run build`
- **Prévisualiser le build de production :** `npm run preview`

## Fonctionnalités et contrôles

### Vitesse du moteur et séparation temporelle

- Sur le serveur HTTP, l'intervalle par défaut entre deux ticks est de **250 ms** (l'exécution en ligne de commande via `cmd/simulation` conserve un intervalle nul).
- L'intervalle `tickIntervalMs` est configurable entre **0 et 1000 ms** avant le lancement et en cours de simulation (`0 ms` correspond à la vitesse maximale ; un tick représente toujours une minute simulée).
- **Pendant la simulation**, la carte suit automatiquement le dernier snapshot reçu et seuls les contrôles temps réel du moteur sont accessibles (les contrôles de lecture locale de l'historique sont masqués).
- **Après la fin (`completed`)**, les contrôles modifiant le moteur sont masqués/désactivés et les contrôles de lecture locale de l'historique sont libérés (**Lire / Pause**, **Tick suivant**, **Réinitialiser**, **Vitesse de lecture** locale sans requête HTTP, curseur de navigation temporelle).

### Contrôles en temps réel pendant la simulation

- **Pause / Reprendre** : bouton dans la barre d'outils permettant de mettre en pause ou reprendre l'exécution du moteur (`POST /api/simulation/pause`). L'état local n'est mis à jour qu'après confirmation HTTP `200` du backend et est réinitialisé au démarrage de chaque nouvelle simulation. Ce contrôle agit sur le moteur et est distinct de la lecture locale (**Lire / Pause**) disponible après la fin de la simulation.
- **Vitesse du moteur** : sélecteur dans la barre d'outils (`1000`, `500`, `250`, `100`, `50`, `0 ms`).
- **Tableau d'information (`InfoBoard`)** : sélecteur de mode (`perfect`, `delayed`, `noisy`, `relayed`). Les paramètres internes (`DelayTicks`, `NoiseQueueStd`, `NoisePriceStd`, `RelayRefreshTicks`) restent ceux définis au lancement ; un avertissement informatif s'affiche si `delayed` est sélectionné avec un délai initial de `0` tick ou si `noisy` est sélectionné avec des paramètres de bruit nuls.
- **Ajout de véhicule** : bouton **Ajouter un véhicule** dans la barre d'outils (ajoute un véhicule par clic en réutilisant intégralement la configuration initiale de la simulation).
- **Suppression de véhicule** : bouton **Supprimer le véhicule** dans l'inspecteur du véhicule sélectionné. L'action est désactivée lorsque le véhicule est en file d'attente (`queued`) ou en charge (`charging`).
- **Panne et réparation de station** : boutons **Mettre en panne** et **Réparer** dans l'inspecteur de la station sélectionnée, tenant compte de l'état réel de la station et de ses bornes (y compris en cas de panne partielle de bornes).
- **Déplacement fluide des véhicules** : entre deux ticks, chaque véhicule avance le long de sa route (`route` du snapshot, ou plus court chemin recalculé s'il a changé de trajet). La durée suit la vitesse choisie ; pas d'animation à 0 ms ni lors d'un saut dans l'historique. C'est uniquement de l'affichage : l'image a un tick de retard sur les chiffres du panneau.
- **Trajet du véhicule sélectionné** : son itinéraire restant est tracé sur la carte jusqu'à sa destination ou sa station. Rien n'est tracé s'il est à l'arrêt.
- **Coupure et réouverture de voies** : clic direct sur une route de la carte (`GridMap` ou `Compiègne`), puis bouton **Couper la route** ou **Rouvrir la route** dans l'inspecteur. La correspondance des arêtes est bidirectionnelle ; les voies coupées s'affichent en rouge pointillé (légende **Route coupée**) à partir du champ `disabledEdges` des snapshots sans modifier `MapDefinition`. Elles restent sélectionnables et sont également reflétées lors de la relecture de l'historique selon le snapshot consulté.

### Statistiques et résultats pour une population dynamique

- Les statistiques instantanées reflètent les agents présents dans le snapshot courant.
- Les statistiques cumulées du backend conservent la contribution historique des véhicules retirés avant la fin de la simulation (temps cumulés d'attente/charge, distance totale, distance moyenne sur l'ensemble des véhicules distincts observés, nombre total de véhicules immobilisés).
- Dans l'onglet **Résultats**, le tableau de comparaison entre véhicules et le sélecteur d'évolution individuelle incluent tous les véhicules ayant participé à la simulation à partir de leurs dernières statistiques connues ; les véhicules supprimés avant le dernier tick sont identifiés par le marqueur **Retiré** et aucune valeur n'est inventée pour les ticks antérieurs à leur création ou postérieurs à leur suppression.

## Contrat HTTP / SSE

Le frontend s'appuie sur les dix routes exposées par `backend/serveur.go` :

1. **`POST /api/simulation`** *(paramètre optionnel `?tickIntervalMs=0..1000`, défaut `250`)* : envoie `config.Config` en JSON PascalCase (`DisallowUnknownFields`) et démarre une simulation (`202 Accepted`, `{"status":"started"}`).
2. **`POST /api/simulation/pause`** : met en pause ou reprend le moteur (`{"paused": true}` ou `{"paused": false}` -> `200 OK`, `{"paused": true|false}`).
3. **`POST /api/simulation/speed`** : modifie l'intervalle réel entre ticks (`{"tickIntervalMs": 250}` -> `200 OK`, `{"tickIntervalMs": 250}`).
4. **`POST /api/simulation/infoboard`** : modifie le mode du tableau d'information (`{"mode": "delayed"}` -> `200 OK`, `{"mode": "delayed"}`).
5. **`POST /api/simulation/cars`** : ajoute un véhicule selon la configuration initiale (`202 Accepted`, `{"status":"queued"}`).
6. **`DELETE /api/simulation/cars/{id}`** : demande la suppression d'un véhicule (`202 Accepted`, `{"status":"queued"}`).
7. **`POST /api/simulation/stations/{id}/breakdown`** : met en panne ou répare une station (`{"broken": true}` -> `202 Accepted`, `{"status":"queued"}`). `broken: true` met la station en panne ; `broken: false` la répare.
8. **`POST /api/simulation/edges`** : coupe ou rétablit une arête de façon bidirectionnelle (`{"fromNodeId": "node-0", "toNodeId": "node-1", "disabled": true}` -> `202 Accepted`, `{"status":"queued"}`). `disabled: true` coupe la voie ; `disabled: false` la rétablit.
9. **`GET /api/map`** : retourne la `MapDefinition` réelle en JSON camelCase (`version`, `nodes`, `edges`).
10. **`GET /api/events`** : flux SSE standard (`text/event-stream`, événement `message`) émettant les `ResultatBackend` (`Snapshot` camelCase + 4 blocs statistiques PascalCase). Le flux se ferme à réception du statut `completed`. En cas de reconnexion sur la même exécution, l'historique est retransmis et dédupliqué par tick dans `src/utils/simulationHistory.ts`.

Les opérations asynchrones (`202 Accepted`, `{"status":"queued"}`) sont mises en file côté moteur ; l'interface reflète uniquement l'état effectif confirmé par les snapshots SSE suivants. Toutes les routes de contrôle retournent `409 Conflict` une fois la simulation terminée.

## Limitations connues

- **Suppression d'un véhicule en file d'attente ou en charge** : le frontend désactive le bouton et le backend rejette la requête (`409 Conflict`) en s'appuyant sur le dernier snapshot reçu. Comme l'état d'un véhicule peut évoluer entre cette vérification et l'application de la commande au tick suivant, la protection définitive dépend du moteur (`cmdRemoveCar.apply` dans `simulation/simulator.go`).
- **Canal de commandes du moteur (`simu.commands`)** : le canal de commandes du moteur a une capacité de 64 éléments et les appels `SpawnCar`, `RemoveCar` et `ToggleEdge` effectuent un envoi bloquant ; un afflux massif de commandes alors que le moteur est ralenti ou en fin d'exécution peut bloquer la requête correspondante.
- **Synchronisation de l'état de pause** : l'état `paused` n'est pas encore transmis dans les snapshots SSE ; le frontend conserve un état local mis à jour uniquement après confirmation HTTP `200` de `POST /api/simulation/pause` et réinitialisé à chaque nouvelle simulation. Les contrôles **Lire / Pause** de l'historique agissent uniquement sur la visualisation locale après la fin de la simulation.
- **Double émission du dernier tick** : le dernier tick est émis en `running` puis en `completed` ; le backend et l'historique frontend dédupliquent ce tick pour éviter toute double comptabilisation.
- **`TempsMoyenAttente` vs `TempsTotalAttente`** : `TempsMoyenAttente` porte sur les attentes terminées aux stations (`sum(TotalWaitingMin) / sum(CompletedWaits)`), tandis que `TempsTotalAttente` cumule les temps d'attente de l'ensemble des véhicules ayant participé à la simulation.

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
    │   ├── CarInspector.tsx      # Inspection d'un véhicule et suppression en cours de simulation
    │   ├── CumulativeStatsSection.tsx # Section réutilisable des 11 statistiques cumulées (StatistiquesCumulees)
    │   ├── Header.tsx            # En-tête et identification du projet
    │   ├── HistoryNavigationBar.tsx # Barre de navigation temporelle dans l'historique (post-complétion)
    │   ├── InspectorPanel.tsx    # Orchestration de l'inspection (véhicule, station, route, état absent)
    │   ├── InstantaneousStatsSection.tsx # Section réutilisable des 19 statistiques instantanées (Statistiques)
    │   ├── Legend.tsx            # Légende des états des véhicules et des routes coupées
    │   ├── MapCanvas.tsx         # Composant Canvas 2D réutilisable (zoom, pan, survol, sélection agents/routes)
    │   ├── MapPanel.tsx          # Panneau carte, contrôles cartographiques et légende
    │   ├── Navigation.tsx        # Navigation entre les trois pages principales
    │   ├── navigationItems.ts    # Définition des pages et entrées de navigation
    │   ├── SimulationToolbar.tsx # Contrôles moteur temps réel (en cours) / lecture locale (après complétion)
    │   ├── StationInspector.tsx  # Inspection d'une station et mise en panne / réparation en cours de simulation
    │   ├── StatsPanel.tsx        # Panneau latéral à onglets (Instantanées / Cumulées)
    │   └── carStatusMeta.ts      # Libellés et couleurs des statuts de véhicules
    ├── pages/
    │   ├── SimulationPage.tsx    # Page Simulation
    │   ├── ConfigurationPage.tsx # Page Configuration (formulaire complet, vitesse initiale et validation locale)
    │   └── ResultsPage.tsx       # Page Résultats (résumé, graphiques SVG statiques, tableaux et évolution individuelle)
    ├── services/
    │   ├── simulationApi.ts      # Client HTTP Fetch pour les 9 routes REST et l'URL SSE
    │   ├── simulationApi.test.ts # Tests du client HTTP, validation des réponses et gestion des erreurs
    │   └── simulationStream.ts   # Service SSE EventSource (validation JSON ResultatBackend et disabledEdges)
    ├── utils/
    │   ├── agentInspection.ts    # Sélection, résolution (véhicule, station, route) et formatage d'inspection
    │   ├── agentLayout.ts        # Positionnement visuel, associations bornes/files, orientation et hit targets
    │   ├── carMotion.ts          # Position des véhicules entre deux ticks et trajet restant
    │   ├── agentRenderer.ts      # Rendu Canvas 2D des véhicules et stations (avec survol et sélection)
    │   ├── configPresets.ts      # Scénarios prédéfinis dérivés de configs/*.yaml
    │   ├── configConversions.ts  # Conversions pourcentages <-> fractions
    │   ├── validateConfig.ts     # Validation locale alignée sur config/config.go
    │   ├── mapGeometry.ts        # Bornes, indexation, caméra, conversions monde <-> Canvas et détection d'arêtes
    │   ├── mapLoader.ts          # Chargement des fixtures de test et génération de grille
    │   ├── mapRenderer.ts        # Rendu Canvas 2D des voies et surcouche des routes coupées
    │   ├── resultsData.ts        # Séries temporelles, comparaisons, évolutions individuelles et historique des véhicules
    │   ├── simulationHistory.ts  # Historique ordonné, déduplication des ticks répétés et navigation temporelle
    │   ├── snapshotPlayback.ts   # Chargement des fixtures de test et vitesses de lecture locale
    │   ├── statsFormatting.ts    # Formatage numérique français et unités (kWh, km, min, %, €, €/kWh)
    │   └── *.test.ts(x)          # Tests unitaires Vitest
    ├── hooks/
    │   └── useSimulationResults.ts # Hook unifié (cycle HTTP/SSE, contrôles temps réel, historique et lecture locale)
    ├── mocks/
    │   ├── contracts.fixture.ts  # Fixtures statiques de test
    │   ├── maps/                 # Fixtures MapDefinition utilisées uniquement par les tests unitaires
    │   └── demos/                # Fixtures ResultatBackend utilisées uniquement par les tests unitaires
    ├── styles/
    │   ├── fonts.css             # Déclarations @font-face (GitLab Sans locale)
    │   ├── tokens.css            # Variables CSS (palette, typographie, dimensions)
    │   └── app.css               # Styles globaux et mise en page
    ├── types/
    │   ├── snapshot.ts           # Contrats issus de api/types.go (SimulationSnapshot, agents, disabledEdges, métriques)
    │   ├── map.ts                # Contrats de carte (MapDefinition, MapNode, MapEdge)
    │   ├── backend.ts            # Contrats issus de backend/ (ResultatBackend et blocs statistiques)
    │   ├── config.ts             # Contrats issus de config/config.go (Config et sous-structures)
    │   ├── index.ts              # Point d'entrée unique des types
    │   └── contracts.test.ts     # Tests de cohérence des contrats et fixtures
    ├── App.tsx                   # Orchestration de la navigation et de la configuration
    ├── App.test.tsx              # Tests de structure visuelle, navigation et contrôles
    └── main.tsx                  # Point de montage React
```

## Origine des fixtures de test et références Go

- Les fixtures dans `src/mocks/maps/` et `src/mocks/demos/` sont utilisées exclusivement par les tests unitaires et proviennent de sorties réelles du moteur Go (`simu.MapDefinition()` et `backend.ConsommerSnapshots`).
- Les données géographiques de Compiègne proviennent d'**OpenStreetMap** (licence **ODbL 1.0**, `© Contributeurs OpenStreetMap`, https://www.openstreetmap.org/copyright).
- Les types TypeScript sont alignés directement sur `api/types.go`, `config/config.go`, `simulation/snapshot.go`, `simulation/simulator.go` et le package `backend/`.

Pour régénérer les fixtures cartographiques depuis la racine du dépôt :

```bash
go run ./cmd/simulation -config configs/minimal.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/minimal.map.json

go run ./cmd/simulation -config configs/experience.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/compiegne-center.map.json

go run ./cmd/simulation -config configs/compiegne_large.yaml -snapshots=true
# Copier et compacter snapshots/map.json vers frontend/src/mocks/maps/compiegne-large.map.json
```
