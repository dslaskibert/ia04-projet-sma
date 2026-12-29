import { useMemo } from 'react';
import type { SimulationResultEntry } from '../../types';
import {
  buildCarEvolution,
  buildStationEvolution,
  collectHistoricalCarStats,
  compareNaturalId,
} from '../../utils/resultsData';
import {
  formatIntegerFr,
  formatKm,
  formatKWh,
  formatMinutes,
  formatPercentFromRatio,
} from '../../utils/statsFormatting';
import { SimpleLineChart } from '../charts/SimpleLineChart';

export type EvolutionAgentKind = 'car' | 'station';

interface AgentEvolutionSectionProps {
  entries: readonly SimulationResultEntry[];
  latest: SimulationResultEntry;
  agentKind: EvolutionAgentKind;
  selectedId: string;
  onChangeKind: (kind: EvolutionAgentKind) => void;
  onChangeId: (id: string) => void;
}

export function AgentEvolutionSection({
  entries,
  latest,
  agentKind,
  selectedId,
  onChangeKind,
  onChangeId,
}: AgentEvolutionSectionProps) {
  const { carIds, removedCarIds } = useMemo(() => {
    const { cars, removedCarIds: removed } = collectHistoricalCarStats(entries);
    return {
      carIds: cars.map((c) => c.ID),
      removedCarIds: removed,
    };
  }, [entries]);

  const stationIds = useMemo(() => {
    const list = latest.statistiquesStations?.map((s) => s.ID) ?? [];
    return [...list].sort(compareNaturalId);
  }, [latest.statistiquesStations]);

  const availableIds = agentKind === 'car' ? carIds : stationIds;
  const effectiveId = availableIds.includes(selectedId)
    ? selectedId
    : (availableIds[0] ?? '');

  const carEvolution = useMemo(
    () =>
      agentKind === 'car' && effectiveId !== ''
        ? buildCarEvolution(entries, effectiveId)
        : null,
    [agentKind, entries, effectiveId],
  );

  const stationEvolution = useMemo(
    () =>
      agentKind === 'station' && effectiveId !== ''
        ? buildStationEvolution(entries, effectiveId)
        : null,
    [agentKind, entries, effectiveId],
  );

  return (
    <section
      className="results-section"
      aria-label="Évolution individuelle d’un agent"
    >
      <div className="results-table-header">
        <h3>Évolution individuelle d’un agent</h3>
        <div className="agent-evolution-controls">
          <div
            className="agent-kind-toggle"
            role="group"
            aria-label="Type d’agent à analyser"
          >
            <button
              type="button"
              className={
                agentKind === 'car'
                  ? 'btn-secondary-small active'
                  : 'btn-secondary-small'
              }
              onClick={() => onChangeKind('car')}
            >
              Véhicule ({carIds.length})
            </button>
            <button
              type="button"
              className={
                agentKind === 'station'
                  ? 'btn-secondary-small active'
                  : 'btn-secondary-small'
              }
              onClick={() => onChangeKind('station')}
            >
              Station ({stationIds.length})
            </button>
          </div>

          <label className="agent-select-label">
            <span>Agent</span>
            <select
              aria-label="Sélectionner un agent à analyser"
              value={effectiveId}
              disabled={availableIds.length === 0}
              onChange={(e) => onChangeId(e.target.value)}
            >
              {availableIds.length === 0 ? (
                <option value="">Aucun disponible</option>
              ) : (
                availableIds.map((id) => (
                  <option key={id} value={id}>
                    {agentKind === 'car' && removedCarIds.has(id)
                      ? `${id} (Retiré)`
                      : id}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
      </div>

      {effectiveId === '' ? (
        <p className="hint">
          Aucun agent disponible dans les statistiques individuelles.
        </p>
      ) : agentKind === 'car' && carEvolution ? (
        <>
          {carEvolution.latest && (
            <div className="evolution-summary-strip">
              <span>
                <strong>{carEvolution.id}</strong>
                {removedCarIds.has(carEvolution.id) && (
                  <span className="car-removed-tag">Retiré</span>
                )}
              </span>
              <span>
                Batterie actuelle :{' '}
                <b>{formatKWh(carEvolution.latest.BatterieActuelle, 1)}</b>
              </span>
              <span>
                Min / Moy :{' '}
                <b>
                  {formatKWh(carEvolution.latest.BatterieMinimum, 1)} /{' '}
                  {formatKWh(carEvolution.latest.BatterieMoyenne, 1)}
                </b>
              </span>
              <span>
                Distance :{' '}
                <b>{formatKm(carEvolution.latest.DistanceParcourue, 2)}</b>
              </span>
              <span>
                Attente / Charge :{' '}
                <b>
                  {formatMinutes(carEvolution.latest.TempsAttente)} /{' '}
                  {formatMinutes(carEvolution.latest.TempsCharge)}
                </b>
              </span>
              <span>
                Pannes :{' '}
                <b>{formatIntegerFr(carEvolution.latest.NombrePannesBatterie)}</b>
              </span>
            </div>
          )}

          <div className="charts-grid">
            <SimpleLineChart
              title={`Batterie — ${carEvolution.id}`}
              unit="kWh"
              series={carEvolution.batteries}
              decimals={1}
            />
            <SimpleLineChart
              title={`Distance parcourue — ${carEvolution.id}`}
              unit="km"
              series={carEvolution.distance}
              decimals={2}
            />
            <SimpleLineChart
              title={`Temps d’attente et de charge — ${carEvolution.id}`}
              unit="min"
              series={carEvolution.times}
              decimals={0}
            />
          </div>
        </>
      ) : stationEvolution ? (
        <>
          {stationEvolution.latest && (
            <div className="evolution-summary-strip">
              <span>
                <strong>{stationEvolution.id}</strong>
              </span>
              <span>
                Bornes :{' '}
                <b>
                  {formatIntegerFr(stationEvolution.latest.BornesOccupees)} occ.
                  / {formatIntegerFr(stationEvolution.latest.BornesDisponibles)}{' '}
                  dispo. ({formatIntegerFr(stationEvolution.latest.NombreBornes)})
                </b>
              </span>
              <span>
                Occup. moy. :{' '}
                <b>
                  {formatPercentFromRatio(
                    stationEvolution.latest.TauxOccupationMoyen,
                    1,
                  )}
                </b>
              </span>
              <span>
                Servis :{' '}
                <b>
                  {formatIntegerFr(
                    stationEvolution.latest.NombreVoituresServies,
                  )}
                </b>
              </span>
              <span>
                Énergie :{' '}
                <b>{formatKWh(stationEvolution.latest.EnergieFournie, 2)}</b>
              </span>
              <span>
                Saturation :{' '}
                <b>
                  {formatMinutes(stationEvolution.latest.TempsTotalSaturation)} (
                  {formatIntegerFr(
                    stationEvolution.latest.NombreEpisodesSaturation,
                  )}{' '}
                  ép.)
                </b>
              </span>
            </div>
          )}

          <div className="charts-grid">
            <SimpleLineChart
              title={`Taux d’occupation — ${stationEvolution.id}`}
              unit="%"
              series={stationEvolution.occupancy}
              yMin={0}
              yMax={100}
              decimals={1}
            />
            <SimpleLineChart
              title={`File d’attente — ${stationEvolution.id}`}
              unit="véh."
              series={stationEvolution.queues}
              decimals={1}
            />
            <SimpleLineChart
              title={`Énergie fournie — ${stationEvolution.id}`}
              unit="kWh"
              series={stationEvolution.energy}
              decimals={2}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}
