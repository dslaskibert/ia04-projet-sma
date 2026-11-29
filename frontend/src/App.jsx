import { useEffect, useState } from 'react'

// Importation des données JSON locales (remplaçables plus tard par SSE)
import snapshots from './data/snapshots.json'
import mapData from './data/map.json'

// Importation des composants de visualisation
import SimulationMap from './components/SimulationMap.jsx'
import SimulationMetrics from './components/SimulationMetrics.jsx'
import CarTable from './components/CarTable.jsx'
import StationTable from './components/StationTable.jsx'

// Traduction des statuts globaux de la simulation (provenant du snapshot)
const STATUTS_SIMULATION = {
  idle: 'Inactif',
  running: 'En cours',
  paused: 'En pause',
  stopped: 'Arrêtée',
  completed: 'Terminée',
}

// Vitesses simples de lecture locale (1x = 1 snapshot par seconde réelle)
const VITESSES_LECTURE = [
  { valeur: 0.5, label: '0,5× (2 s / tick)' },
  { valeur: 1, label: '1× (1 s / tick)' },
  { valeur: 2, label: '2× (0,5 s / tick)' },
  { valeur: 4, label: '4× (0,25 s / tick)' },
]

// Conversion du tick en temps simulé (1 tick = 1 minute simulée)
function formaterTempsSimule(tick) {
  if (typeof tick !== 'number' || tick < 0) {
    return '—'
  }
  if (tick < 60) {
    return `${tick} min`
  }
  const heures = Math.floor(tick / 60)
  const minutes = String(tick % 60).padStart(2, '0')
  return `${heures} h ${minutes} (${tick} min)`
}

export default function App() {
  // État local de lecture des snapshots (n'altère pas le statut du moteur)
  const [indexTick, setIndexTick] = useState(0)
  const [enLecture, setEnLecture] = useState(false)
  const [vitesse, setVitesse] = useState(1)

  const totalSnapshots = snapshots.length
  const dernierIndex = Math.max(0, totalSnapshots - 1)

  // Lecture automatique séquentielle des snapshots locaux via setInterval
  useEffect(() => {
    if (!enLecture || totalSnapshots <= 1) {
      return undefined
    }

    const delaiMs = Math.round(1000 / vitesse)
    const timer = setInterval(() => {
      setIndexTick((indexActuel) => {
        if (indexActuel >= dernierIndex) {
          setEnLecture(false)
          return dernierIndex
        }
        return indexActuel + 1
      })
    }, delaiMs)

    return () => clearInterval(timer)
  }, [enLecture, vitesse, totalSnapshots, dernierIndex])

  // Actions des contrôles de navigation locale
  function basculerLecture() {
    if (enLecture) {
      setEnLecture(false)
      return
    }
    // Si on est déjà à la fin, relance la lecture depuis le premier tick
    if (indexTick >= dernierIndex) {
      setIndexTick(0)
    }
    setEnLecture(true)
  }

  function allerTickPrecedent() {
    setEnLecture(false)
    setIndexTick((indexActuel) => Math.max(0, indexActuel - 1))
  }

  function allerTickSuivant() {
    setEnLecture(false)
    setIndexTick((indexActuel) => Math.min(dernierIndex, indexActuel + 1))
  }

  function recommencer() {
    setEnLecture(false)
    setIndexTick(0)
  }

  function changerTickParBarre(event) {
    setEnLecture(false)
    setIndexTick(Number(event.target.value))
  }

  // Extraction du snapshot courant et de ses sections
  const snapshotCourant = snapshots[indexTick] || {}
  const simulation = snapshotCourant.simulation || {}
  const cars = snapshotCourant.cars || []
  const stations = snapshotCourant.stations || []
  const metrics = snapshotCourant.metrics || {}

  const statutLabel = STATUTS_SIMULATION[simulation.status] || simulation.status || '—'
  const versionCarteSnapshot = simulation.mapVersion || '—'
  const versionCarteChargee = mapData?.version || '—'
  const carteIncompatible =
    Boolean(simulation.mapVersion && mapData?.version) &&
    simulation.mapVersion !== mapData.version

  const dernierTick = snapshots[dernierIndex]?.simulation?.tick ?? dernierIndex

  return (
    <main className="app">
      {/* 1. Informations générales de la simulation */}
      <header className="header panel">
        <div className="header-title">
          <h1>IA04 — Visualisation de la simulation SMA</h1>
          <p className="subtitle">
            Démonstration dynamique locale sur grille routière (données fictives)
          </p>
        </div>

        <dl className="sim-info">
          <div>
            <dt>Identifiant</dt>
            <dd>{simulation.id || '—'}</dd>
          </div>
          <div>
            <dt>Tick actuel</dt>
            <dd>{typeof simulation.tick === 'number' ? simulation.tick : '—'}</dd>
          </div>
          <div>
            <dt>Temps simulé</dt>
            <dd>{formaterTempsSimule(simulation.tick)}</dd>
          </div>
          <div>
            <dt>Statut</dt>
            <dd>{statutLabel}</dd>
          </div>
          <div>
            <dt>Version de la carte</dt>
            <dd>{versionCarteSnapshot}</dd>
          </div>
        </dl>
      </header>

      {/* Alerte si la carte locale ne correspond pas au snapshot */}
      {carteIncompatible && (
        <div className="alert-error" role="alert">
          Erreur de cohérence : le snapshot attend la carte « {versionCarteSnapshot} », mais la
          carte chargée est en version « {versionCarteChargee} ».
        </div>
      )}

      {/* 2. Carte du réseau (élément principal de la démonstration) */}
      <SimulationMap
        mapData={mapData}
        cars={cars}
        stations={stations}
        carteIncompatible={carteIncompatible}
      />

      {/* 3. Contrôles de lecture locale des snapshots */}
      <section className="panel playback-panel" aria-label="Contrôles de lecture">
        <div className="panel-header">
          <h2>Lecture de la démonstration</h2>
          <span className="panel-meta">
            Tick {typeof simulation.tick === 'number' ? simulation.tick : indexTick} / {dernierTick}{' '}
            · 1 tick = 1 min simulée
          </span>
        </div>

        <div className="playback-controls">
          <div className="playback-buttons">
            <button
              type="button"
              className="btn btn-primary"
              onClick={basculerLecture}
              disabled={totalSnapshots <= 1}
            >
              {enLecture ? 'Pause' : 'Lecture'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={allerTickPrecedent}
              disabled={indexTick <= 0}
            >
              Tick précédent
            </button>
            <button
              type="button"
              className="btn"
              onClick={allerTickSuivant}
              disabled={indexTick >= dernierIndex}
            >
              Tick suivant
            </button>
            <button
              type="button"
              className="btn"
              onClick={recommencer}
              disabled={indexTick === 0 && !enLecture}
            >
              Recommencer
            </button>
          </div>

          <label className="speed-control">
            <span>Vitesse :</span>
            <select
              value={vitesse}
              onChange={(event) => setVitesse(Number(event.target.value))}
            >
              {VITESSES_LECTURE.map((option) => (
                <option key={option.valeur} value={option.valeur}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="playback-timeline">
          <input
            type="range"
            min={0}
            max={dernierIndex}
            value={indexTick}
            onChange={changerTickParBarre}
            disabled={totalSnapshots <= 1}
            aria-label="Position dans les ticks"
          />
        </div>
      </section>

      {/* 4. Indicateurs globaux */}
      <SimulationMetrics metrics={metrics} cars={cars} stations={stations} />

      {/* 5. Tableau des véhicules */}
      <CarTable cars={cars} />

      {/* 6. Tableau des stations */}
      <StationTable stations={stations} />
    </main>
  )
}
