// Représentation statique du graphe routier, des stations et des véhicules en SVG

// Couleurs et libellés associés aux états des véhicules (conformes au contrat)
const ETATS_VOITURE = {
  moving: { label: 'En déplacement', color: '#2563eb' },
  to_station: { label: 'Vers une station', color: '#7c3aed' },
  queued: { label: "En file d'attente", color: '#d97706' },
  charging: { label: 'En charge', color: '#16a34a' },
  arrived: { label: 'Arrivé', color: '#475569' },
  stranded: { label: 'Immobilisé', color: '#dc2626' },
}

const COULEUR_STATION = '#0f766e'

export default function SimulationMap({
  mapData,
  cars = [],
  stations = [],
  carteIncompatible = false,
}) {
  // Blocage explicite si la version de la carte ne correspond pas au snapshot
  if (carteIncompatible) {
    return (
      <section className="panel panel-map">
        <h2>Carte du réseau</h2>
        <p className="empty-message">
          Affichage désactivé : la carte chargée est incompatible avec la version attendue par le
          snapshot.
        </p>
      </section>
    )
  }

  const nodes = mapData?.nodes || []
  const edges = mapData?.edges || []

  if (nodes.length === 0) {
    return (
      <section className="panel panel-map">
        <h2>Carte du réseau</h2>
        <p className="empty-message">Aucun nœud défini dans la carte.</p>
      </section>
    )
  }

  // Projection dynamique des coordonnées du JSON dans un repère SVG spacieux
  const largeurSvg = 920
  const hauteurSvg = 600
  const margeX = 115
  const margeHaut = 72
  const margeBas = 105

  const valeursX = nodes.map((node) => node.x)
  const valeursY = nodes.map((node) => node.y)
  const minX = Math.min(...valeursX)
  const maxX = Math.max(...valeursX)
  const minY = Math.min(...valeursY)
  const maxY = Math.max(...valeursY)

  const etendueX = maxX - minX
  const etendueY = maxY - minY

  // Convertit une coordonnée (x, y) du graphe en pixels SVG sans division par zéro
  function projeter(x, y) {
    const px =
      etendueX === 0
        ? largeurSvg / 2
        : margeX + ((x - minX) / etendueX) * (largeurSvg - 2 * margeX)
    const py =
      etendueY === 0
        ? hauteurSvg / 2
        : margeHaut + ((y - minY) / etendueY) * (hauteurSvg - margeHaut - margeBas)
    return { x: px, y: py }
  }

  // Indexation des nœuds par identifiant (résolution par ID et non par position dans le tableau)
  const noeudsParId = {}
  for (const node of nodes) {
    const coords = projeter(node.x, node.y)
    noeudsParId[node.id] = {
      ...node,
      svgX: coords.x,
      svgY: coords.y,
    }
  }

  // Regroupement des stations par nœud (ignore les nœuds inexistants)
  const stationsParNoeud = {}
  let stationsIgnorees = 0
  for (const station of stations) {
    if (!noeudsParId[station.nodeId]) {
      stationsIgnorees += 1
      continue
    }
    if (!stationsParNoeud[station.nodeId]) {
      stationsParNoeud[station.nodeId] = []
    }
    stationsParNoeud[station.nodeId].push(station)
  }

  // Regroupement des véhicules par nœud pour éviter qu'ils ne se superposent
  const voituresParNoeud = {}
  let voituresIgnorees = 0
  for (const car of cars) {
    const nodeId = car.position?.nodeId
    if (!nodeId || !noeudsParId[nodeId]) {
      voituresIgnorees += 1
      continue
    }
    if (!voituresParNoeud[nodeId]) {
      voituresParNoeud[nodeId] = []
    }
    voituresParNoeud[nodeId].push(car)
  }

  return (
    <section className="panel panel-map">
      <div className="panel-header">
        <h2>Carte du réseau</h2>
        <span className="panel-meta">
          {nodes.length} nœuds · {edges.length} arêtes · {stations.length} stations · {cars.length}{' '}
          véhicules
        </span>
      </div>

      <div className="map-container">
        <svg
          className="map-svg"
          viewBox={`0 0 ${largeurSvg} ${hauteurSvg}`}
          role="img"
          aria-label="Représentation du graphe routier, des stations et des véhicules"
        >
          {/* Représentation des arêtes (lignes droites entre deux nœuds) */}
          <g>
            {edges.map((edge) => {
              const depart = noeudsParId[edge.fromNodeId]
              const arrivee = noeudsParId[edge.toNodeId]
              if (!depart || !arrivee) {
                return null
              }

              return (
                <line
                  key={edge.id}
                  x1={depart.svgX}
                  y1={depart.svgY}
                  x2={arrivee.svgX}
                  y2={arrivee.svgY}
                  stroke="#cbd5e1"
                  strokeWidth="2.5"
                >
                  <title>
                    {`${edge.id} (${edge.fromNodeId} → ${edge.toNodeId} · ${edge.lengthKm} km)`}
                  </title>
                </line>
              )
            })}
          </g>

          {/* Représentation des nœuds (cercles avec identifiant) */}
          <g>
            {nodes.map((node) => {
              const p = noeudsParId[node.id]
              return (
                <g key={node.id}>
                  <circle
                    cx={p.svgX}
                    cy={p.svgY}
                    r="7"
                    fill="#ffffff"
                    stroke="#334155"
                    strokeWidth="2.5"
                  >
                    <title>{`${node.id} (${node.x}, ${node.y})`}</title>
                  </circle>
                  <text
                    x={p.svgX}
                    y={p.svgY + 20}
                    textAnchor="middle"
                    className="map-node-label"
                  >
                    {node.id}
                  </text>
                </g>
              )
            })}
          </g>

          {/* Affichage des stations (losanges placés au-dessus de leur nœud) */}
          <g>
            {Object.entries(stationsParNoeud).map(([nodeId, listeStations]) => {
              const noeud = noeudsParId[nodeId]
              return listeStations.map((station, index) => {
                // Décalage horizontal simple si plusieurs stations occupent le même nœud
                const decalageX = (index - (listeStations.length - 1) / 2) * 64
                const cx = noeud.svgX + decalageX
                const cy = noeud.svgY - 24
                const taille = 9
                const points = `${cx},${cy - taille} ${cx + taille},${cy} ${cx},${cy + taille} ${cx - taille},${cy}`

                return (
                  <g key={station.id}>
                    <polygon
                      points={points}
                      fill={COULEUR_STATION}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    >
                      <title>
                        {`Station ${station.id} sur ${station.nodeId} (${station.status})`}
                      </title>
                    </polygon>
                    <text
                      x={cx}
                      y={cy - 15}
                      textAnchor="middle"
                      className="map-station-label"
                    >
                      {station.id}
                    </text>
                  </g>
                )
              })
            })}
          </g>

          {/* Positionnement des véhicules (carrés colorés répartis en grille locale sous le nœud) */}
          <g>
            {Object.entries(voituresParNoeud).map(([nodeId, listeVoitures]) => {
              const noeud = noeudsParId[nodeId]
              const maxParLigne = 3

              return listeVoitures.map((car, index) => {
                const ligne = Math.floor(index / maxParLigne)
                const colonne = index % maxParLigne
                const nbSurLigne = Math.min(
                  maxParLigne,
                  listeVoitures.length - ligne * maxParLigne,
                )

                // Centrage de chaque ligne de véhicules pour éviter les chevauchements
                const decalageX = (colonne - (nbSurLigne - 1) / 2) * 50
                const cx = noeud.svgX + decalageX
                const cy = noeud.svgY + 38 + ligne * 32
                const etat = ETATS_VOITURE[car.status] || {
                  label: car.status || 'Inconnu',
                  color: '#64748b',
                }

                return (
                  <g key={car.id}>
                    <rect
                      x={cx - 6.5}
                      y={cy - 6.5}
                      width="13"
                      height="13"
                      fill={etat.color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    >
                      <title>{`${car.id} — ${etat.label} (nœud ${nodeId})`}</title>
                    </rect>
                    <text
                      x={cx}
                      y={cy + 17}
                      textAnchor="middle"
                      className="map-car-label"
                    >
                      {car.id}
                    </text>
                  </g>
                )
              })
            })}
          </g>
        </svg>
      </div>

      {/* Avertissement discret si un agent référence un nœud absent de la carte */}
      {(voituresIgnorees > 0 || stationsIgnorees > 0) && (
        <p className="map-warning">
          Certains agents n&apos;ont pas pu être placés car leur nœud est absent de la carte (
          {voituresIgnorees} véhicule(s), {stationsIgnorees} station(s)).
        </p>
      )}

      {/* Légende des éléments du graphe et des états des véhicules */}
      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-shape legend-node" /> Nœud
        </span>
        <span className="legend-item">
          <span className="legend-shape legend-edge" /> Arête
        </span>
        <span className="legend-item">
          <span className="legend-shape legend-station" /> Station
        </span>
        {Object.entries(ETATS_VOITURE).map(([cle, info]) => (
          <span className="legend-item" key={cle}>
            <span
              className="legend-shape legend-car"
              style={{ backgroundColor: info.color }}
            />
            {info.label}
          </span>
        ))}
      </div>
    </section>
  )
}
