import { Legend } from './Legend';

export function MapPanel() {
  const zoomHint = "Le zoom sera disponible lors de l'affichage de la carte (étape 04)";

  return (
    <section className="map-panel" aria-label="Zone de la carte">
      <div className="map-label">
        <b>Réseau routier</b>
        <small>Zone réservée à la carte et aux agents</small>
      </div>

      <div className="map-placeholder">
        <p>
          <strong>Espace réservé à la carte de simulation</strong>
        </p>
        <p className="hint">
          Le rendu cartographique (étape 04) et les véhicules / stations
          (étape 05) seront affichés dans cette zone.
        </p>
      </div>

      <Legend />

      <div className="map-zoom" aria-label="Contrôles de zoom">
        <button type="button" disabled aria-label="Dézoomer" title={zoomHint}>
          −
        </button>
        <button type="button" disabled aria-label="Zoomer" title={zoomHint}>
          +
        </button>
      </div>
    </section>
  );
}
