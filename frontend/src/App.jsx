// Importation des données JSON locales (remplaçables plus tard par SSE)
import snapshot from './data/snapshot.json'
import mapData from './data/map.json'

// Importation des composants de visualisation
import SimulationMetrics from './components/SimulationMetrics.jsx'
import SimulationMap from './components/SimulationMap.jsx'
import CarTable from './components/CarTable.jsx'
import StationTable from './components/StationTable.jsx'

// Traduction des statuts globaux de la simulation
const STATUTS_SIMULATION = {
  idle: 'Inactif',
  running: 'En cours',
  paused: 'En pause',
  stopped: 'Arrêtée',
  completed: 'Terminée',
}

// Conversion du tick en temps simulé (1 tick = 1 minute)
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
  // Extraction sécurisée des sections du snapshot
  const simulation = snapshot?.simulation || {}
  const cars = snapshot?.cars || []
  const stations = snapshot?.stations || []
  const metrics = snapshot?.metrics || {}

  const statutLabel = STATUTS_SIMULATION[simulation.status] || simulation.status || '—'
  const versionCarteSnapshot = simulation.mapVersion || '—'
  const versionCarteChargee = mapData?.version || '—'
  const carteIncompatible =
    Boolean(simulation.mapVersion && mapData?.version) &&
    simulation.mapVersion !== mapData.version

  return (
    <main className="app">
      {/* En-tête et état général de la simulation */}
      <header className="header panel">
        <div className="header-title">
          <h1>IA04 — Visualisation de la simulation SMA</h1>
          <p className="subtitle">
            Réseau de véhicules électriques et stations de recharge (données locales)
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

      {/* Indicateurs globaux */}
      <SimulationMetrics metrics={metrics} cars={cars} stations={stations} />

      {/* Représentation statique du graphe */}
      <SimulationMap
        mapData={mapData}
        cars={cars}
        stations={stations}
        carteIncompatible={carteIncompatible}
      />

      {/* Tableau des véhicules */}
      <CarTable cars={cars} />

      {/* Tableau des stations */}
      <StationTable stations={stations} />
    </main>
  )
}
