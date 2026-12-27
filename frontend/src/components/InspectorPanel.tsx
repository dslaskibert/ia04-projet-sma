import type {
  AgentSelection,
  ResolvedSelection,
} from '../utils/agentInspection';
import { formatKm } from '../utils/statsFormatting';
import { CarInspector } from './CarInspector';
import { StationInspector } from './StationInspector';

interface InspectorPanelProps {
  resolved?: ResolvedSelection;
  canControl?: boolean;
  isActionPending?: boolean;
  onRemoveCar?: (carId: string) => void;
  onSetStationBreakdown?: (stationId: string, broken: boolean) => void;
  onToggleEdge?: (
    fromNodeId: string,
    toNodeId: string,
    disabled: boolean,
  ) => void;
  onSelectAgent?: (selection: AgentSelection | null) => void;
  onClose?: () => void;
}

export function InspectorPanel({
  resolved = { status: 'none' },
  canControl = false,
  isActionPending = false,
  onRemoveCar,
  onSetStationBreakdown,
  onToggleEdge,
  onSelectAgent,
  onClose,
}: InspectorPanelProps) {
  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      onSelectAgent?.(null);
    }
  };

  if (resolved.status === 'none') {
    return (
      <section aria-label="Inspection d'agent">
        <h3>Agent sélectionné</h3>
        <p className="hint">
          Cliquez sur un véhicule, une station ou une route sur la carte pour
          consulter ses informations détaillées.
        </p>
      </section>
    );
  }

  if (resolved.status === 'missing') {
    return (
      <section aria-label="Inspection d'agent">
        <div className="inspector-card">
          <div className="inspector-header">
            <strong className="inspector-title">
              {resolved.selection.id}
            </strong>
            <button
              type="button"
              className="btn-secondary-small"
              onClick={handleClose}
              aria-label="Fermer l’inspection"
            >
              Fermer
            </button>
          </div>
          <p className="hint inspector-note" role="status">
            Cet agent n’est plus présent dans le snapshot courant. Sélectionnez
            un autre agent sur la carte.
          </p>
        </div>
      </section>
    );
  }

  if (resolved.status === 'edge') {
    const { edge, disabled } = resolved;
    return (
      <section aria-label="Inspection de la route">
        <div
          className="inspector-card"
          aria-label={`Inspection de la route ${edge.fromNodeId} - ${edge.toNodeId}`}
        >
          <div className="inspector-header">
            <div>
              <strong className="inspector-title">Route {edge.id}</strong>
              <span
                className={`inspector-badge${disabled ? ' inspector-badge-danger' : ''}`}
              >
                <i
                  className="status-dot"
                  style={{
                    backgroundColor: disabled
                      ? 'var(--color-status-stranded)'
                      : 'var(--color-status-charging)',
                  }}
                  aria-hidden="true"
                />
                {disabled ? 'Coupée' : 'Ouverte'}
              </span>
            </div>
            <button
              type="button"
              className="btn-secondary-small"
              onClick={handleClose}
              aria-label="Fermer l’inspection"
            >
              Fermer
            </button>
          </div>

          {canControl && onToggleEdge && (
            <div className="inspector-group">
              <h4>Actions en cours de simulation</h4>
              <div className="inspector-actions">
                <button
                  type="button"
                  className={
                    disabled
                      ? 'btn-secondary-small'
                      : 'btn-secondary-small btn-danger-small'
                  }
                  disabled={isActionPending}
                  onClick={() =>
                    onToggleEdge(edge.fromNodeId, edge.toNodeId, !disabled)
                  }
                >
                  {disabled ? 'Rouvrir la route' : 'Couper la route'}
                </button>
              </div>
            </div>
          )}

          <div className="inspector-group">
            <h4>Informations sur la voie</h4>
            <div className="metric-row">
              <span>Nœud A</span>
              <b>{edge.fromNodeId}</b>
            </div>
            <div className="metric-row">
              <span>Nœud B</span>
              <b>{edge.toNodeId}</b>
            </div>
            <div className="metric-row">
              <span>Longueur</span>
              <b>{formatKm(edge.lengthKm, 2)}</b>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Inspection d'agent">
      {resolved.status === 'car' ? (
        <CarInspector
          car={resolved.car}
          stats={resolved.stats}
          canControl={canControl}
          isActionPending={isActionPending}
          onRemoveCar={onRemoveCar}
          onSelectStation={
            onSelectAgent
              ? (stationId) =>
                  onSelectAgent({ kind: 'station', id: stationId })
              : undefined
          }
          onClose={handleClose}
        />
      ) : (
        <StationInspector
          station={resolved.station}
          stats={resolved.stats}
          canControl={canControl}
          isActionPending={isActionPending}
          onSetStationBreakdown={onSetStationBreakdown}
          onSelectCar={
            onSelectAgent
              ? (carId) => onSelectAgent({ kind: 'car', id: carId })
              : undefined
          }
          onClose={handleClose}
        />
      )}
    </section>
  );
}
