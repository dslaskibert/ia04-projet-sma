# Frontend — Simulation IA04 (Véhicules électriques et bornes de recharge)

Interface web React + TypeScript pour le projet multi-agents **IA04** (UTC), destinée à visualiser et piloter la simulation Go d'un réseau urbain de bornes de recharge.

> État actuel (**étape 03 — configuration de la simulation**) : structure visuelle complète (GitLab Sans locale) et page `Configuration` fonctionnelle avec presets issus des YAML du dépôt, édition complète, validation locale alignée sur `config/config.go` et conservation de l'état lors de la navigation. Aucun serveur HTTP, client SSE ni moteur de simulation parallèle n'est implémenté.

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
    │   ├── config/               # Sections du formulaire de configuration (général, carte, véhicules, stations, réseau, tableau d'info)
    │   ├── Header.tsx            # En-tête et identification du projet
    │   ├── Navigation.tsx        # Navigation entre les trois pages principales
    │   ├── navigationItems.ts    # Définition des pages et entrées de navigation
    │   ├── SimulationToolbar.tsx # Barre de contrôles et informations d'exécution
    │   ├── MapPanel.tsx          # Zone principale réservée à la carte et au zoom
    │   ├── Legend.tsx            # Légende des 6 états des véhicules
    │   ├── StatsPanel.tsx        # Panneau latéral des statistiques (contrat Statistiques)
    │   ├── InspectorPanel.tsx    # Zone réservée à l'inspection d'un agent
    │   └── carStatusMeta.ts      # Libellés et couleurs des statuts de véhicules
    ├── pages/
    │   ├── SimulationPage.tsx    # Page Simulation
    │   ├── ConfigurationPage.tsx # Page Configuration (formulaire complet et validation locale)
    │   └── ResultsPage.tsx       # Page Résultats (structure réservée étape 09)
    ├── utils/
    │   ├── configPresets.ts      # Scénarios prédéfinis dérivés de configs/*.yaml
    │   ├── configConversions.ts  # Conversions pourcentages <-> fractions sans bornage silencieux
    │   ├── validateConfig.ts     # Validation locale alignée sur config/config.go
    │   └── config.test.ts        # Tests des presets, conversions et validations
    ├── mocks/
    │   └── contracts.fixture.ts  # Fixtures statiques de développement et de test
    ├── styles/
    │   ├── fonts.css             # Déclarations @font-face (GitLab Sans locale)
    │   ├── tokens.css            # Variables CSS (palette, typographie, dimensions V4)
    │   └── app.css               # Styles globaux et mise en page conventionnelle
    ├── types/
    │   ├── snapshot.ts           # Contrats issus de api/types.go (SimulationSnapshot, agents, métriques)
    │   ├── map.ts                # Contrats de carte (MapDefinition, MapNode, MapEdge), indépendants des snapshots
    │   ├── backend.ts            # Contrats issus de backend/ (ResultatBackend, Statistiques, BatterieExtreme)
    │   ├── config.ts             # Contrats issus de config/config.go (Config et sous-structures)
    │   ├── index.ts              # Point d'entrée unique des types
    │   └── contracts.test.ts     # Tests de cohérence des contrats et fixtures
    ├── App.tsx                   # Orchestration simple de la navigation
    ├── App.test.tsx              # Tests de structure visuelle et de navigation
    └── main.tsx                  # Point de montage React
```

Les dossiers additionnels (`hooks/`, `services/`) seront créés au fil des étapes suivantes lorsqu'ils auront un usage concret.

## Références aux contrats Go

Les types TypeScript sont directement dérivés des structures Go existantes dans le projet :

- **Snapshots et carte** : `api/types.go`, `simulation/snapshot.go`, `simulation/simulator.go` (et la spécification de référence `Struct_GO_IA04.pdf`).
  - `MapDefinition` reste séparé de `SimulationSnapshot`, conformément au contrat : la géométrie est chargée indépendamment des snapshots périodiques.
  - Les coordonnées de `MapNode` (`x`, `y`) sont exprimées en mètres dans le référentiel local de la carte (`GridMap` ou projection équirectangulaire pour `CompiegneMap`).
  - Les longueurs d'arêtes (`MapEdge.lengthKm`) et distances (`CarState.distanceKm`) sont en kilomètres ; les énergies en `kWh` ; les puissances en `kW` ; les prix en `€/kWh` ; les durées en minutes simulées (1 tick = 1 minute).
- **Statistiques et sortie backend** : `backend/snapshots.go` et `backend/statistiques.go` (branche `feat/backend`).
  - Les statistiques exposées par `Statistiques` correspondent exactement à celles implémentées côté Go, sans indicateur inventé.
- **Configuration** : `config/config.go` et scénarios de référence dans `configs/` (`minimal.yaml`, `experience.yaml`, `compiegne_large.yaml`).

## Points en attente pour la sérialisation et l'intégration future

Plusieurs décisions techniques devront être confirmées avec le backend Go avant l'intégration HTTP/SSE (étapes 03, 07 et 10) :

1. **Absence de tags `json` sur `ResultatBackend`, `Statistiques` et `BatterieExtreme` (`backend/*.go`)** :
   - Sans tags `json:"..."`, `encoding/json` en Go sérialise les champs en **PascalCase** (`Snapshot`, `Statistiques`, `NombreVoitures`, etc.).
   - Les types TypeScript dans `src/types/backend.ts` reflètent ce comportement effectif. Si des tags `json` en `camelCase` sont ajoutés ultérieurement côté backend, ces interfaces devront être mises à jour conjointement.
2. **Tags uniquement YAML sur `config.Config` (`config/config.go`)** :
   - `config/config.go` ne possède que des tags `yaml:"..."` en `snake_case` et aucun tag `json:"..."`.
   - En Go, `encoding/json` ne lit pas les tags YAML : une sérialisation/désérialisation JSON directe utilise les noms des champs Go (PascalCase) et ne reconnaît pas les clés `snake_case` (comme `max_ticks`).
   - Les types dans `src/types/config.ts` utilisent donc les noms de champs Go actuels et documentent en commentaire la clé YAML correspondante. Il faudra convenir d'un contrat JSON explicite (ajout de tags `json` dans `config/config.go` ou DTO dédié) avant d'envoyer une configuration par HTTP.
3. **Endpoints HTTP et flux SSE non encore implémentés** :
   - La branche `feat/backend` communique actuellement par channels Go (`Simu.Snapshots()` -> `backend.ConsommerSnapshots` -> `backend.ConsommerResultatsFrontend`).
   - Les routes HTTP (chargement de `MapDefinition`, envoi de `Config`, démarrage/réinitialisation, flux SSE de `ResultatBackend` ou `SimulationSnapshot`) et la gestion CORS devront être définies avant l'étape 07.
4. **Cas limites et divergences mineures côté moteur/backend** :
   - `backend.ValeursBatteries` accède à `snapshot.Cars[0]` sans vérifier `len(snapshot.Cars) == 0`, alors que `config.go` autorise `cars.count == 0`.
   - `simulation/simulator.go` démarre les ticks à `1` (pas de snapshot pour le tick `0`), fige `MapVersion` à `"v1"` et `MapEdge.Directed` à `false` (même lorsque `compiegne.go` connaît les sens uniques `oneWay`).
   - `SimulationStatus` ne publie activement que `"running"` et `"completed"` (`idle`, `paused`, `stopped` sont commentés dans `api/types.go`).
   - Le calcul de `AverageTravelTimeMin` et `TotalEnergyConsumedKWh` dans `simulation/snapshot.go` diffère partiellement de la description du PDF (moyenne sur tous les véhicules ayant `TravelTimeMin > 0` plutôt que les seuls arrivés ; énergie consommée approximée par `BatteryCapacityKWh - BatteryKWh`).
