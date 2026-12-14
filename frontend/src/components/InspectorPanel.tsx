import type {
  AgentSelection,
  ResolvedSelection,
} from '../utils/agentInspection';
import { CarInspector } from './CarInspector';
import { StationInspector } from './StationInspector';

interface InspectorPanelProps {
  resolved?: ResolvedSelection;
  onSelectAgent?: (selection: AgentSelection | null) => void;
  onClose?: () => void;
}

export function InspectorPanel({
  resolved = { status: 'none' },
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
          Cliquez sur un véhicule ou une station sur la carte pour consulter ses
          informations détaillées.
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

  return (
    <section aria-label="Inspection d'agent">
      {resolved.status === 'car' ? (
        <CarInspector
          car={resolved.car}
          stats={resolved.stats}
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
