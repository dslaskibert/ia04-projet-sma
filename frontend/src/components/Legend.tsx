import { CAR_STATUS_ITEMS } from './carStatusMeta';

export function Legend() {
  return (
    <div className="map-legend" aria-label="Légende des états des véhicules">
      {CAR_STATUS_ITEMS.map((item) => (
        <span key={item.status}>
          <i
            className="status-dot"
            style={{ backgroundColor: item.colorVar }}
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
      <span>
        <i className="legend-road-disabled" aria-hidden="true" />
        Route coupée
      </span>
    </div>
  );
}
