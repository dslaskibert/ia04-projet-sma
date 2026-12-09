# Simulation d’un réseau urbain de bornes de recharge pour véhicules autonomes

Projet de groupe en **IA04 (Systèmes Multi-Agents)** à l'UTC, en automne 2026

Simulation multi-agent en Go d'un réseau de bornes de recharge pour véhicules électriques autonomes, visant à étudier l'impact du partage d'information entre agents sur la performance collective du réseau. [Note détaillant le sujet](notes_sujet/notes.md)

## Groupe

- David Slaski Bert
- Iago Rhuda Ramos
- Judith Lajouanie
- Arthur Erzinger De Lima

Suivi par M. Sylvain Lagrue

## Structure du projet

```
agent/ interfaces et implémentations des agents (voitures, stations, ...)
environment/ graphes et cartes
simulation/ moteur de simulation
types/ types partagés entre packages
cmd/simulation/ fichier main
```

## Lancement du projet

```
go run cmd/simulation/main.go
```

## Expériences

`configs/experience.yaml` : Compiègne de 7h à 10h, 80 voitures, 4 stations de 3 bornes. On peut changer le mode du tableau d'info, la stratégie, le prix et la seed sans toucher au fichier :

```
go run ./cmd/simulation -config configs/experience.yaml -mode delayed -strategie shortest_queue -prix congestion -seed 3 -resultats resultats.csv
```

`-resultats` ajoute une ligne avec les mesures de la simu dans le csv, `-series` donne les files et les prix à chaque tick.

Pour tout lancer (5 seeds) et avoir les moyennes dans `resultats/moyennes.csv` :

```
powershell -ExecutionPolicy Bypass -File scripts\experiences.ps1
```

Sur Mac ou Linux : `bash scripts/experiences.sh`
