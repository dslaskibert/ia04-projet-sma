// Tableau détaillé des véhicules présents dans le snapshot

// Libellés et couleurs des états (identiques à la carte)
const ETATS_VOITURE = {
  moving: { label: 'En déplacement', color: '#2563eb' },
  to_station: { label: 'Vers une station', color: '#7c3aed' },
  queued: { label: "En file d'attente", color: '#d97706' },
  charging: { label: 'En charge', color: '#16a34a' },
  arrived: { label: 'Arrivé', color: '#475569' },
  stranded: { label: 'Immobilisé', color: '#dc2626' },
}

const STRATEGIES = {
  nearest: 'Plus proche',
}

// Calcul du pourcentage de batterie : 100 * énergie restante / capacité maximale
function formaterBatterie(batteryKWh, batteryCapacityKWh) {
  if (
    typeof batteryKWh !== 'number' ||
    typeof batteryCapacityKWh !== 'number' ||
    batteryCapacityKWh <= 0
  ) {
    return '—'
  }

  const pourcentage = (batteryKWh / batteryCapacityKWh) * 100
  const pctTexte = pourcentage.toLocaleString('fr-FR', { maximumFractionDigits: 0 })
  const energieTexte = batteryKWh.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
  const capaciteTexte = batteryCapacityKWh.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

  return `${pctTexte} % (${energieTexte} / ${capaciteTexte} kWh)`
}

export default function CarTable({ cars = [] }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Véhicules</h2>
        <span className="panel-meta">{cars.length} véhicule(s)</span>
      </div>

      {cars.length === 0 ? (
        <p className="empty-message">Aucun véhicule présent dans ce snapshot.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Identifiant</th>
                <th>Position actuelle</th>
                <th>Statut</th>
                <th>Batterie</th>
                <th>Destination</th>
                <th>Station cible</th>
                <th>Station actuelle</th>
                <th>Stratégie</th>
              </tr>
            </thead>
            <tbody>
              {cars.map((car) => {
                const etat = ETATS_VOITURE[car.status] || {
                  label: car.status || '—',
                  color: '#64748b',
                }
                const strategie = STRATEGIES[car.strategy] || car.strategy || '—'

                return (
                  <tr key={car.id}>
                    <td className="cell-id">{car.id}</td>
                    <td>{car.position?.nodeId || '—'}</td>
                    <td>
                      <span className="status-badge">
                        <span
                          className="status-dot"
                          style={{ backgroundColor: etat.color }}
                        />
                        {etat.label}
                      </span>
                    </td>
                    <td>{formaterBatterie(car.batteryKWh, car.batteryCapacityKWh)}</td>
                    <td>{car.destinationNodeId || '—'}</td>
                    <td>{car.targetStationId || '—'}</td>
                    <td>{car.currentStationId || '—'}</td>
                    <td>{strategie}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
