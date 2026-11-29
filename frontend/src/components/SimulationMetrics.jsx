// Affichage des indicateurs globaux de la simulation

function formatNombre(valeur, decimalesMax = 1) {
  return valeur.toLocaleString('fr-FR', { maximumFractionDigits: decimalesMax })
}

// Calcul du temps d'attente moyen global (somme des attentes / somme des attentes terminées)
function calculerTempsAttenteMoyen(stations) {
  let totalAttenteMin = 0
  let totalAttentesTerminees = 0

  for (const station of stations) {
    if (typeof station.totalWaitingMin === 'number' && typeof station.completedWaits === 'number') {
      totalAttenteMin += station.totalWaitingMin
      totalAttentesTerminees += station.completedWaits
    }
  }

  // Éviter la division par zéro : aucune attente terminée -> donnée indisponible
  if (totalAttentesTerminees <= 0) {
    return '—'
  }

  return `${formatNombre(totalAttenteMin / totalAttentesTerminees)} min`
}

// Calcul du taux d'occupation instantané des bornes fonctionnelles (hors bornes en panne)
function calculerTauxOccupation(stations) {
  let bornesOccupees = 0
  let bornesFonctionnelles = 0

  for (const station of stations) {
    const bornes = station.pumps || []
    for (const borne of bornes) {
      if (borne.status === 'occupied') {
        bornesOccupees += 1
        bornesFonctionnelles += 1
      } else if (borne.status === 'available') {
        bornesFonctionnelles += 1
      }
    }
  }

  // Éviter la division par zéro : aucune borne fonctionnelle -> donnée indisponible
  if (bornesFonctionnelles <= 0) {
    return '—'
  }

  const pourcentage = (bornesOccupees / bornesFonctionnelles) * 100
  return `${formatNombre(pourcentage)} %`
}

export default function SimulationMetrics({ metrics, cars = [], stations = [] }) {
  // Lecture des compteurs depuis metrics, avec repli simple sur la liste des véhicules si absents
  const vehiculesActifs =
    typeof metrics?.activeCars === 'number'
      ? metrics.activeCars
      : cars.filter((car) => car.status !== 'arrived' && car.status !== 'stranded').length

  const vehiculesEnDeplacement =
    typeof metrics?.movingCars === 'number'
      ? metrics.movingCars
      : cars.filter((car) => car.status === 'moving' || car.status === 'to_station').length

  const vehiculesEnAttente =
    typeof metrics?.queuedCars === 'number'
      ? metrics.queuedCars
      : cars.filter((car) => car.status === 'queued').length

  const vehiculesEnCharge =
    typeof metrics?.chargingCars === 'number'
      ? metrics.chargingCars
      : cars.filter((car) => car.status === 'charging').length

  const vehiculesArrives =
    typeof metrics?.arrivedCars === 'number'
      ? metrics.arrivedCars
      : cars.filter((car) => car.status === 'arrived').length

  const vehiculesImmobilises =
    typeof metrics?.strandedCars === 'number'
      ? metrics.strandedCars
      : cars.filter((car) => car.status === 'stranded').length

  // Calcul des indicateurs dérivés des stations
  const tempsAttenteMoyen = calculerTempsAttenteMoyen(stations)
  const tauxOccupation = calculerTauxOccupation(stations)

  const indicateurs = [
    { label: 'Véhicules actifs', valeur: vehiculesActifs },
    { label: 'En déplacement', valeur: vehiculesEnDeplacement },
    { label: 'En attente', valeur: vehiculesEnAttente },
    { label: 'En charge', valeur: vehiculesEnCharge },
    { label: 'Arrivés', valeur: vehiculesArrives },
    { label: 'Immobilisés', valeur: vehiculesImmobilises },
    { label: 'Stations', valeur: stations.length },
    { label: "Temps d'attente moyen", valeur: tempsAttenteMoyen },
    { label: "Taux d'occupation des bornes", valeur: tauxOccupation },
  ]

  return (
    <section className="panel">
      <h2>Indicateurs globaux</h2>
      <div className="metrics-grid">
        {indicateurs.map((item) => (
          <div className="metric-card" key={item.label}>
            <span className="metric-label">{item.label}</span>
            <strong className="metric-value">{item.valeur}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}
