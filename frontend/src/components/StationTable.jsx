// Affichage des stations, de leurs bornes et de leurs files d'attente

const STATUTS_STATION = {
  operational: 'Opérationnelle',
  degraded: 'Dégradée',
  closed: 'Fermée',
}

function formaterPrix(prix) {
  if (typeof prix !== 'number') {
    return '—'
  }
  return `${prix.toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €/kWh`
}

// Calcul du taux d'occupation d'une station (bornes en panne exclues)
function calculerOccupationStation(bornes) {
  let occupees = 0
  let disponibles = 0
  let enPanne = 0

  for (const borne of bornes) {
    if (borne.status === 'occupied') {
      occupees += 1
    } else if (borne.status === 'available') {
      disponibles += 1
    } else if (borne.status === 'broken') {
      enPanne += 1
    }
  }

  const fonctionnelles = occupees + disponibles
  const taux =
    fonctionnelles > 0
      ? `${((occupees / fonctionnelles) * 100).toLocaleString('fr-FR', {
          maximumFractionDigits: 1,
        })} %`
      : '—'

  return { occupees, disponibles, enPanne, taux }
}

// Calcul du temps d'attente moyen d'une station (uniquement si au moins une attente terminée)
function calculerAttenteMoyenneStation(station) {
  if (
    typeof station.totalWaitingMin !== 'number' ||
    typeof station.completedWaits !== 'number' ||
    station.completedWaits <= 0
  ) {
    return '—'
  }

  const moyenne = station.totalWaitingMin / station.completedWaits
  return `${moyenne.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} min`
}

// Résumé lisible des véhicules branchés sur les bornes (et des pannes éventuelles)
function formaterBornes(bornes) {
  const details = []

  for (const borne of bornes) {
    if (borne.status === 'broken') {
      details.push(`${borne.id} : en panne`)
    } else if (borne.carId) {
      const puissance = typeof borne.powerKW === 'number' ? ` (${borne.powerKW} kW)` : ''
      details.push(`${borne.id} : ${borne.carId}${puissance}`)
    }
  }

  return details.length > 0 ? details.join(', ') : 'Aucun'
}

export default function StationTable({ stations = [] }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Stations de recharge</h2>
        <span className="panel-meta">{stations.length} station(s)</span>
      </div>

      {stations.length === 0 ? (
        <p className="empty-message">Aucune station présente dans ce snapshot.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Identifiant</th>
                <th>Nœud</th>
                <th>Statut</th>
                <th>Prix / kWh</th>
                <th>En file</th>
                <th>Bornes occupées</th>
                <th>Bornes disponibles</th>
                <th>Occupation</th>
                <th>Attente moyenne</th>
                <th>Véhicules branchés</th>
                <th>File d&apos;attente</th>
              </tr>
            </thead>
            <tbody>
              {stations.map((station) => {
                const bornes = station.pumps || []
                const file = station.queueCarIds || []
                const { occupees, disponibles, taux } = calculerOccupationStation(bornes)
                const attenteMoyenne = calculerAttenteMoyenneStation(station)
                const statutLabel = STATUTS_STATION[station.status] || station.status || '—'

                return (
                  <tr key={station.id}>
                    <td className="cell-id">{station.id}</td>
                    <td>{station.nodeId || '—'}</td>
                    <td>{statutLabel}</td>
                    <td>{formaterPrix(station.pricePerKWh)}</td>
                    <td>{file.length}</td>
                    <td>{occupees}</td>
                    <td>{disponibles}</td>
                    <td>{taux}</td>
                    <td>{attenteMoyenne}</td>
                    <td>{formaterBornes(bornes)}</td>
                    <td>{file.length > 0 ? file.join(', ') : 'Aucun'}</td>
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
