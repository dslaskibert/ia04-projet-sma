# IA04 — Contexte du projet SMA

## 1. Présentation

Projet académique de l'UV IA04 (Systèmes multi-agents), à l'Université de Technologie de Compiègne (UTC).

L'objectif est de simuler un ensemble de véhicules électriques circulant sur un réseau routier et interagissant avec des stations de recharge. Le projet permet d'observer comment les décisions individuelles des véhicules et la capacité des stations produisent des phénomènes collectifs : files d'attente, congestion, occupation des bornes et répartition de la demande de recharge.

Il ne s'agit pas d'un système réel de navigation ou de gestion de stations, mais d'un environnement de simulation destiné à l'expérimentation.

## 2. Les agents et leur environnement

### Agent Voiture

Chaque véhicule possède une identité, une position, une destination, une batterie et une stratégie de décision. Il se déplace sur le graphe routier et consomme de l'énergie. Lorsqu'il a besoin de se recharger, il choisit une station, s'y rend, attend une borne si nécessaire, recharge sa batterie et poursuit son trajet selon les règles du moteur.

La stratégie de référence prévue pour les premiers jalons est le choix de la station la plus proche. Les règles précises de consommation, de sélection, de fin de recharge et de fin de trajet doivent être vérifiées dans le code Go existant.

États proposés dans le contrat public : moving, to_station, queued, charging, stranded, arrived.

### Agent Station

Une station est située sur un nœud du réseau. Elle dispose de bornes de recharge, d'une file d'attente et d'un prix de recharge. Elle traite les demandes des véhicules, attribue les bornes disponibles et gère les sessions de recharge.

Chaque borne peut être libre ou occupée ; les pannes sont une extension éventuelle. Le prix est prévu en euros par kWh ; la puissance nominale des bornes reste à confirmer avec Judith.

### Environnement routier — GridMap

Le réseau est représenté par un graphe de nœuds et d'arêtes. Les nœuds représentent des positions ou intersections ; les arêtes représentent les voies de circulation. Le projet prévoit notamment Dijkstra pour les itinéraires, la génération des véhicules et l'accès aux arêtes. Une intégration ultérieure de la carte de Compiègne est prévue.

Au J3, les véhicules se déplacent de nœud en nœud. Le moteur ne fournit pas de position intermédiaire sur une arête.

### Moteur de simulation

Le moteur coordonne les agents Go (goroutines et synchronisation des ticks). Un tick correspond exactement à une minute simulée, sans durée réelle imposée. Après la synchronisation, le moteur produit un état cohérent de la simulation. La logique de déplacement, de consommation, de choix des stations et de recharge appartient aux agents et au moteur, jamais au frontend.

## 3. Déroulement conceptuel

1. Initialisation du réseau, des stations et des véhicules selon la configuration.
2. Déclenchement d'un tick par le moteur.
3. Actions des agents : déplacement, consommation, demande de recharge, attente ou recharge selon leur état.
4. Synchronisation des agents.
5. Publication d'un snapshot décrivant l'état à la fin du tick.
6. Répétition jusqu'à la fin de l'exécution.

Le snapshot décrit le résultat des actions ; il n'est ni une commande ni une nouvelle simulation.

## 4. Objectifs d'observation

- Temps d'attente moyen avant la recharge.
- Taux d'occupation des bornes fonctionnelles.
- Localisation des véhicules et des stations, état des batteries, files et déplacements.
- À terme, comparaison des stratégies et analyse de la répartition de la demande, des effets de congestion et des comportements collectifs.

Les extensions de modélisation évoquées incluent l'information partagée sur les stations (éventuellement retardée, bruitée ou partielle), les stratégies alternatives et la capacité du réseau électrique. Elles ne sont pas des fonctionnalités garanties du moteur actuel et ne doivent pas être implémentées dans la première version de l'interface.

## 5. Architecture cible

```mermaid
flowchart TD
 U["Utilisateur"] -->|"Configuration"| F["Frontend React"]
 F -->|"Visualisation"| U
 F -->|"HTTP / JSON"| B["Backend Go"]
 B -->|"SSE / JSON"| F
 B -->|"SimulationConfig / channel Go (proposé)"| M["Moteur Go"]
 M -->|"SimulationSnapshot / channel Go"| B
```

- Le moteur simule et produit les snapshots.
- Le backend reçoit les états Go, adapte les données, calcule les indicateurs dérivables et transmet le JSON au frontend. Il recevra ultérieurement les configurations utilisateur.
- Le frontend présente les états et ne reproduit pas la logique du moteur.
- Le SSE est prévu entre le backend et le navigateur, pas entre le moteur et le backend. Le channel de configuration et sa structure exacte restent à confirmer.
- La géométrie statique du graphe (MapDefinition) est distincte du snapshot dynamique.

Le contrat de référence des données est **SIMULATION_SNAPSHOT_CONTRACT.md** : noms et types exacts des champs, unités, énumérations, exemples JSON et règles de disponibilité. Ne pas inventer de champs ni modifier silencieusement le contrat.

## 6. Répartition des responsabilités

| Membre | Responsabilité principale |
|---|---|
| David | Moteur, horloge, dispatch, synchronisation, GridMap, intégration et publication des snapshots |
| Judith | Agent Station, files, bornes, prix et compteurs de station |
| Iago Rhudá | Agent Voiture, déplacement, batterie, stratégie et compteurs individuels |
| Arthur | Frontend React, backend Go de communication, visualisation et métriques |

## 7. Jalons

- J1 : socle concurrent, agents recevant les ticks, premiers états de test.
- J2 : actions réelles des agents, GridMap, Dijkstra, files, recharge, consommation et métriques de base.
- J3 : intégration visuelle ; snapshots complets, mouvement de nœud en nœud, états running puis completed. Priorité aux données nécessaires au temps d'attente moyen et au taux d'occupation.
- J4 : extensions éventuelles selon le temps disponible, notamment compteurs complémentaires, interpolation visuelle, événements explicites, contrôle de pause/reprise/arrêt. Ces extensions ne sont pas des engagements fermes.

Les compteurs non encore implémentés ne doivent pas être affichés comme des mesures nulles. Leur disponibilité doit être confirmée avec l'équipe.

## 8. Première version du frontend — périmètre strict

Le frontend V1 est indépendant de l'intégration réseau. Il utilise un snapshot JSON local et une définition de carte locale cohérente avec celui-ci (exemples dans le contrat).

Objectif : visualiser fidèlement les informations disponibles, sans exécuter de simulation.

- État global : identifiant, tick, temps simulé, statut, version de carte.
- Indicateurs numériques, notamment attente moyenne et occupation.
- Graphe statique simple : lignes pour les arêtes, points pour les nœuds, formes géométriques distinctes pour voitures et stations.
- Tableaux lisibles des véhicules, stations, files et bornes.
- Interface en français ; aucune animation, interpolation, illustration ou cartographie complexe.
- Aucun backend, SSE, polling, WebSocket, formulaire de configuration, commande moteur ni historique des ticks dans cette V1.
- Le frontend doit recevoir les données via des props, afin de pouvoir ultérieurement remplacer la source locale sans refaire la visualisation.

## 9. Représentation et simplicité du code

Utiliser le frontend React/Vite existant (JavaScript/JSX et CSS). Préférer HTML, CSS et SVG natif, quelques composants clairs et des fonctions simples. Ne pas introduire de bibliothèques, patterns, services, stores ou abstractions inutiles.

Organiser le code en sections faciles à expliquer, avec des commentaires courts en français décrivant leur rôle et les calculs non évidents. Prévoir uniquement les vérifications essentielles : division par zéro, données optionnelles, listes vides, référence à un nœud absent. Les données manquantes ou non confirmées sont affichées comme indisponibles, pas comme des mesures réelles.

L'étudiant doit pouvoir comprendre, modifier et expliquer chaque partie du code. Des tests ciblés et un build fonctionnel suffisent pour cette V1 ; pas d'infrastructure disproportionnée.

## 10. Organisation du dépôt

Arborescence connue (hors dépendances et fichiers générés) :

- README.md : documentation existante.
- agent/ : agents Go, notamment car/ et station/.
- cmd/simulation/main.go : point d'entrée de la simulation.
- environment/map.go et environment/gridmap/ : environnement routier.
- simulation/simulator.go : moteur.
- types/types.go : types Go partagés.
- notes_sujet/ : notes du sujet en Markdown et PDF.
- frontend/ : projet React/Vite existant, avec package.json, vite.config.js, src/App.jsx, src/main.jsx et src/styles.css.

Avant de coder, lire ces fichiers et le contrat. Cette documentation résume les décisions connues ; elle ne remplace pas la lecture du code source ni des notes du sujet. Signaler les divergences entre le moteur actuel et le contrat, sans modifier le code des autres membres pour les résoudre.

Pour la V1, limiter les modifications à frontend/. Ne pas créer un second projet React. Ignorer node_modules pendant l'analyse. Les conventions de développement et la demande d'implémentation précisent les tâches autorisées.
