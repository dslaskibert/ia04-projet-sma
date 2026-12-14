interface HistoryNavigationBarProps {
  available: boolean;
  viewedTick: number | null;
  latestTick: number | null;
  viewedIndex: number;
  uniqueTicksCount: number;
  messagesReceived: number;
  isViewingLatest: boolean;
  isCompleted: boolean;
  onSelectIndex: (index: number) => void;
  onStepPrevious: () => void;
  onStepNext: () => void;
  onFollowLatest: () => void;
}

export function HistoryNavigationBar({
  available,
  viewedTick,
  latestTick,
  viewedIndex,
  uniqueTicksCount,
  messagesReceived,
  isViewingLatest,
  isCompleted,
  onSelectIndex,
  onStepPrevious,
  onStepNext,
  onFollowLatest,
}: HistoryNavigationBarProps) {
  const hasHistory = available && uniqueTicksCount > 0;
  const canStepPrevious = hasHistory && viewedIndex > 0;
  const canStepNext = hasHistory && viewedIndex < uniqueTicksCount - 1;
  const canScrub = hasHistory && uniqueTicksCount > 1;
  const isInspectingPast = hasHistory && !isViewingLatest;

  const tickUnit = uniqueTicksCount > 1 ? 'ticks' : 'tick';
  const msgUnit = messagesReceived > 1 ? 'messages' : 'message';

  return (
    <div
      className="history-bar"
      role="region"
      aria-label="Navigation dans l’historique des ticks"
    >
      <span className="history-bar-label">Historique</span>

      <button
        type="button"
        className="btn-secondary-small"
        disabled={!canStepPrevious}
        aria-label="Tick précédent"
        title="Consulter le tick précédent dans l’historique"
        onClick={onStepPrevious}
      >
        ◀ Précédent
      </button>

      <input
        type="range"
        className="history-slider"
        min={0}
        max={Math.max(0, uniqueTicksCount - 1)}
        value={Math.max(0, viewedIndex)}
        disabled={!canScrub}
        aria-label="Curseur d’historique des ticks"
        aria-valuetext={
          viewedTick !== null && latestTick !== null
            ? `Tick ${viewedTick} sur ${latestTick}`
            : 'Aucun tick disponible'
        }
        onChange={(event) => onSelectIndex(Number(event.target.value))}
      />

      <button
        type="button"
        className="btn-secondary-small"
        disabled={!canStepNext}
        aria-label="Tick suivant dans l’historique"
        title="Consulter le tick suivant dans l’historique"
        onClick={onStepNext}
      >
        Suivant ▶
      </button>

      <button
        type="button"
        className={
          hasHistory && isViewingLatest
            ? 'btn-secondary-small active'
            : 'btn-secondary-small'
        }
        disabled={!hasHistory || isViewingLatest}
        title="Revenir au dernier résultat reçu"
        onClick={onFollowLatest}
      >
        Dernier tick
      </button>

      <span className="toolbar-spacer" />

      <div className="history-bar-info">
        {!hasHistory ? (
          <span className="history-meta">Aucun tick enregistré</span>
        ) : isInspectingPast ? (
          <span className="history-badge-past" role="status">
            Consultation historique · Tick {viewedTick} / {latestTick}
          </span>
        ) : (
          <span className="history-meta">
            Dernier tick : <b>{latestTick}</b>
            {isCompleted ? ' (terminée)' : ''}
          </span>
        )}
        {hasHistory && (
          <span className="history-counts" title="Nombre de ticks distincts enregistrés et de messages valides reçus">
            {uniqueTicksCount} {tickUnit} · {messagesReceived} {msgUnit}
          </span>
        )}
      </div>
    </div>
  );
}
