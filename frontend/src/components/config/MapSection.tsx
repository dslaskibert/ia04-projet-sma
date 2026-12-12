import type { GridCoordinate, LatLon, MapConfig, MapType } from '../../types';
import {
  formatNumberInput,
  parseNumberInput,
} from '../../utils/configConversions';
import {
  COMPIEGNE_MAP_VARIANTS,
  createMapConfigForType,
} from '../../utils/configPresets';
import type { CompiegneMapVariant } from '../../utils/configPresets';
import { hasErrorsWithPrefix } from '../../utils/validateConfig';
import type { ConfigErrors } from '../../utils/validateConfig';

interface MapSectionProps {
  map: MapConfig;
  errors: ConfigErrors;
  onChange: (nextMap: MapConfig) => void;
}

export function MapSection({ map, errors, onChange }: MapSectionProps) {
  const stationPositions = map.StationPositions ?? [];
  const stationLatLons = map.StationLatLons ?? [];

  const hasStationErrors = hasErrorsWithPrefix(errors, [
    'Map.StationPositions',
    'Map.StationLatLons',
  ]);

  const handleTypeChange = (nextType: MapType) => {
    if (nextType === map.Type) {
      return;
    }
    onChange(createMapConfigForType(nextType));
  };

  const handleCompiegneVariantChange = (
    nextDataPath: CompiegneMapVariant['dataPath'],
  ) => {
    onChange(createMapConfigForType('compiegne', nextDataPath));
  };

  const updateGridStation = (
    index: number,
    coordIndex: 0 | 1,
    rawValue: string,
  ) => {
    const next: GridCoordinate[] = stationPositions.map((pos, i) => {
      if (i !== index) {
        return [pos[0], pos[1]];
      }
      const updated: GridCoordinate = [pos[0], pos[1]];
      updated[coordIndex] = parseNumberInput(rawValue);
      return updated;
    });
    onChange({ ...map, StationPositions: next });
  };

  const addGridStation = () => {
    const next: GridCoordinate[] = [...stationPositions, [0, 0]];
    onChange({ ...map, StationPositions: next });
  };

  const removeGridStation = (index: number) => {
    const next = stationPositions.filter((_, i) => i !== index);
    onChange({ ...map, StationPositions: next });
  };

  const updateLatLonStation = (
    index: number,
    coordIndex: 0 | 1,
    rawValue: string,
  ) => {
    const next: LatLon[] = stationLatLons.map((pos, i) => {
      if (i !== index) {
        return [pos[0], pos[1]];
      }
      const updated: LatLon = [pos[0], pos[1]];
      updated[coordIndex] = parseNumberInput(rawValue);
      return updated;
    });
    onChange({ ...map, StationLatLons: next });
  };

  const addLatLonStation = () => {
    const reference: LatLon = stationLatLons[0] ?? [49.4178, 2.8258];
    const next: LatLon[] = [...stationLatLons, [reference[0], reference[1]]];
    onChange({ ...map, StationLatLons: next });
  };

  const removeLatLonStation = (index: number) => {
    const next = stationLatLons.filter((_, i) => i !== index);
    onChange({ ...map, StationLatLons: next });
  };

  return (
    <section className="config-section" aria-labelledby="config-map-title">
      <h3 id="config-map-title">Carte</h3>

      <div className="config-grid">
        <div className="config-field">
          <label htmlFor="cfg-map-type">Type de carte</label>
          <select
            id="cfg-map-type"
            value={map.Type}
            aria-invalid={Boolean(errors['Map.Type'])}
            onChange={(e) => handleTypeChange(e.target.value as MapType)}
          >
            <option value="grid">Grille régulière</option>
            <option value="compiegne">Compiègne (réseau réel)</option>
          </select>
          {errors['Map.Type'] && (
            <span className="field-error" role="alert">
              {errors['Map.Type']}
            </span>
          )}
        </div>

        {map.Type === 'grid' ? (
          <>
            <div className="config-field">
              <label htmlFor="cfg-map-width">Largeur (nœuds)</label>
              <input
                id="cfg-map-width"
                type="number"
                step="1"
                value={formatNumberInput(map.Width)}
                aria-invalid={Boolean(errors['Map.Width'])}
                onChange={(e) =>
                  onChange({ ...map, Width: parseNumberInput(e.target.value) })
                }
              />
              {errors['Map.Width'] && (
                <span className="field-error" role="alert">
                  {errors['Map.Width']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-map-height">Hauteur (nœuds)</label>
              <input
                id="cfg-map-height"
                type="number"
                step="1"
                value={formatNumberInput(map.Height)}
                aria-invalid={Boolean(errors['Map.Height'])}
                onChange={(e) =>
                  onChange({ ...map, Height: parseNumberInput(e.target.value) })
                }
              />
              {errors['Map.Height'] && (
                <span className="field-error" role="alert">
                  {errors['Map.Height']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-map-spacing">Distance entre les nœuds (m)</label>
              <input
                id="cfg-map-spacing"
                type="number"
                step="any"
                value={formatNumberInput(map.NodeSpacingM)}
                aria-invalid={Boolean(errors['Map.NodeSpacingM'])}
                onChange={(e) =>
                  onChange({
                    ...map,
                    NodeSpacingM: parseNumberInput(e.target.value),
                  })
                }
              />
              {errors['Map.NodeSpacingM'] && (
                <span className="field-error" role="alert">
                  {errors['Map.NodeSpacingM']}
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="config-field config-field-wide">
            <label htmlFor="cfg-compiegne-variant">Zone de Compiègne</label>
            <select
              id="cfg-compiegne-variant"
              value={map.DataPath ?? 'data/compiegne.json'}
              aria-invalid={Boolean(errors['Map.DataPath'])}
              onChange={(e) =>
                handleCompiegneVariantChange(
                  e.target.value as CompiegneMapVariant['dataPath'],
                )
              }
            >
              {COMPIEGNE_MAP_VARIANTS.map((variant) => (
                <option key={variant.dataPath} value={variant.dataPath}>
                  {variant.label}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Le changement de zone charge les stations de référence associées.
            </span>
            {errors['Map.DataPath'] && (
              <span className="field-error" role="alert">
                {errors['Map.DataPath']}
              </span>
            )}
          </div>
        )}
      </div>

      {map.Type === 'grid' ? (
        <details className="config-details" open={hasStationErrors || undefined}>
          <summary>
            <span>
              Positions des stations sur la grille ({stationPositions.length})
            </span>
            {hasStationErrors && (
              <span className="summary-error-badge">Erreurs à corriger</span>
            )}
          </summary>

          <div className="config-details-body">
            <p className="hint">
              Coordonnées entières (x, y) comprises dans la grille [0, largeur −
              1] × [0, hauteur − 1].
            </p>

            {stationPositions.map((pos, index) => {
              const rowError = errors[`Map.StationPositions.${index}`];
              return (
                <div className="config-list-item" key={index}>
                  <div className="config-pair-row">
                    <span className="config-row-label">Station {index + 1}</span>
                    <label className="inline-field">
                      <span>x</span>
                      <input
                        type="number"
                        step="1"
                        aria-label={`Station ${index + 1} coordonnée x`}
                        value={formatNumberInput(pos[0])}
                        aria-invalid={Boolean(rowError)}
                        onChange={(e) =>
                          updateGridStation(index, 0, e.target.value)
                        }
                      />
                    </label>
                    <label className="inline-field">
                      <span>y</span>
                      <input
                        type="number"
                        step="1"
                        aria-label={`Station ${index + 1} coordonnée y`}
                        value={formatNumberInput(pos[1])}
                        aria-invalid={Boolean(rowError)}
                        onChange={(e) =>
                          updateGridStation(index, 1, e.target.value)
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-secondary-small"
                      onClick={() => removeGridStation(index)}
                    >
                      Retirer
                    </button>
                  </div>
                  {rowError && (
                    <span className="field-error" role="alert">
                      {rowError}
                    </span>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              className="btn-secondary-small"
              onClick={addGridStation}
            >
              + Ajouter une station
            </button>
          </div>
        </details>
      ) : (
        <details className="config-details" open={hasStationErrors || undefined}>
          <summary>
            <span>
              Emplacements GPS des stations ({stationLatLons.length})
            </span>
            {hasStationErrors && (
              <span className="summary-error-badge">Erreurs à corriger</span>
            )}
          </summary>

          <div className="config-details-body">
            <p className="hint">
              Chaque station est associée par le moteur au nœud routier le plus
              proche des coordonnées GPS (latitude, longitude).
            </p>

            {errors['Map.StationLatLons'] && (
              <span className="field-error" role="alert">
                {errors['Map.StationLatLons']}
              </span>
            )}

            {stationLatLons.map((pos, index) => {
              const rowError = errors[`Map.StationLatLons.${index}`];
              return (
                <div className="config-list-item" key={index}>
                  <div className="config-pair-row">
                    <span className="config-row-label">Station {index + 1}</span>
                    <label className="inline-field">
                      <span>Lat.</span>
                      <input
                        type="number"
                        step="0.0001"
                        aria-label={`Station ${index + 1} latitude`}
                        value={formatNumberInput(pos[0])}
                        aria-invalid={Boolean(rowError)}
                        onChange={(e) =>
                          updateLatLonStation(index, 0, e.target.value)
                        }
                      />
                    </label>
                    <label className="inline-field">
                      <span>Lon.</span>
                      <input
                        type="number"
                        step="0.0001"
                        aria-label={`Station ${index + 1} longitude`}
                        value={formatNumberInput(pos[1])}
                        aria-invalid={Boolean(rowError)}
                        onChange={(e) =>
                          updateLatLonStation(index, 1, e.target.value)
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-secondary-small"
                      onClick={() => removeLatLonStation(index)}
                    >
                      Retirer
                    </button>
                  </div>
                  {rowError && (
                    <span className="field-error" role="alert">
                      {rowError}
                    </span>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              className="btn-secondary-small"
              onClick={addLatLonStation}
            >
              + Ajouter une station
            </button>
          </div>
        </details>
      )}
    </section>
  );
}
