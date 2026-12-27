import { useEffect, useState } from 'react';
import { HistoryNavigationBar } from '../components/HistoryNavigationBar';
import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import type { SimulationResultsController } from '../hooks/useSimulationResults';
import { resolveSelectedAgent } from '../utils/agentInspection';
import type { AgentSelection } from '../utils/agentInspection';

interface SimulationPageProps {
  results: SimulationResultsController;
}

export function SimulationPage({ results }: SimulationPageProps) {
  const {
    activeRun,
    isStarting,
    isBackendRunning,
    isCompleted,
    engineTickIntervalMs,
    isUpdatingSpeed,
    controlError,
    streamError,
    streamClosedUnexpectedly,
    invalidMessageCount,
    lastInvalidMessageError,
    currentSnapshot,
    previousSnapshot,
    statistiques,
    statistiquesCumulees,
    statistiquesVoitures,
    statistiquesStations,
    viewedTick,
    latestTick,
    viewedIndex,
    uniqueTicksCount,
    isViewingLatest,
    visualPlaybackStatus,
    speedMs,
    play,
    pause,
    stepNext,
    reset,
    setSpeed,
    selectIndex,
    stepHistoryPrev,
    stepHistoryNext,
    followLatest,
    changeEngineSpeed,
    reconnectStream,
  } = results;

  const selectionContextKey = activeRun ? activeRun.runId : 'idle';
  const [selectionEntry, setSelectionEntry] = useState<{
    contextKey: string;
    selection: AgentSelection | null;
  }>({ contextKey: selectionContextKey, selection: null });

  const selectedAgent =
    selectionEntry.contextKey === selectionContextKey
      ? selectionEntry.selection
      : null;

  const setSelectedAgent = (nextSelection: AgentSelection | null) => {
    setSelectionEntry({
      contextKey: selectionContextKey,
      selection: nextSelection,
    });
  };

  // Fermeture de l'inspection avec la touche Échap
  useEffect(() => {
    if (!selectedAgent) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectionEntry({
          contextKey: selectionContextKey,
          selection: null,
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedAgent, selectionContextKey]);

  const hasResults = activeRun !== null && uniqueTicksCount > 0;
  const historyControlsAvailable = hasResults && isCompleted && !isBackendRunning;

  const resolvedSelection = resolveSelectedAgent(
    selectedAgent,
    currentSnapshot,
    statistiquesVoitures,
    statistiquesStations,
  );

  return (
    <div>
      <SimulationToolbar
        isBackendRunning={isBackendRunning}
        engineTickIntervalMs={engineTickIntervalMs}
        isUpdatingSpeed={isUpdatingSpeed}
        onEngineSpeedChange={changeEngineSpeed}
        available={historyControlsAvailable}
        playbackStatus={visualPlaybackStatus}
        viewedIndex={viewedIndex}
        uniqueTicksCount={uniqueTicksCount}
        speedMs={speedMs}
        onPlay={play}
        onPause={pause}
        onStepNext={stepNext}
        onReset={reset}
        onSpeedChange={setSpeed}
      />

      {!isBackendRunning && (
        <HistoryNavigationBar
          available={historyControlsAvailable}
          viewedTick={viewedTick}
          latestTick={latestTick}
          viewedIndex={viewedIndex}
          uniqueTicksCount={uniqueTicksCount}
          isViewingLatest={isViewingLatest}
          onSelectIndex={selectIndex}
          onStepPrevious={stepHistoryPrev}
          onStepNext={stepHistoryNext}
          onFollowLatest={followLatest}
        />
      )}

      {controlError && (
        <div className="demo-notice-bar demo-notice-error" role="alert">
          <span>{controlError}</span>
        </div>
      )}

      {streamError && (
        <div className="demo-notice-bar demo-notice-error" role="alert">
          <span>{streamError}</span>
          {streamClosedUnexpectedly && activeRun && !results.isCompleted && (
            <button
              type="button"
              className="btn-secondary-small"
              onClick={reconnectStream}
            >
              Reconnecter le flux
            </button>
          )}
        </div>
      )}

      {invalidMessageCount > 0 && lastInvalidMessageError && (
        <div className="demo-notice-bar demo-notice-error" role="alert">
          <span>
            {invalidMessageCount === 1
              ? '1 message SSE invalide ignoré : '
              : `${invalidMessageCount} messages SSE invalides ignorés : `}
            {lastInvalidMessageError}
          </span>
        </div>
      )}

      <main className="sim-main">
        <MapPanel
          map={activeRun?.map ?? null}
          snapshot={currentSnapshot}
          previousSnapshot={previousSnapshot}
          selectedAgent={selectedAgent}
          onSelectAgent={setSelectedAgent}
          title={activeRun?.mapTitle ?? ''}
          attribution={activeRun?.mapAttribution}
          loading={isStarting}
        />
        <aside className="sim-aside">
          {resolvedSelection.status !== 'none' && (
            <div className="aside-inspector-slot">
              <InspectorPanel
                resolved={resolvedSelection}
                onSelectAgent={setSelectedAgent}
                onClose={() => setSelectedAgent(null)}
              />
            </div>
          )}
          <StatsPanel
            statistiques={statistiques}
            statistiquesCumulees={statistiquesCumulees}
            onSelectCar={(carId) =>
              setSelectedAgent({ kind: 'car', id: carId })
            }
          />
          {resolvedSelection.status === 'none' && (
            <InspectorPanel
              resolved={resolvedSelection}
              onSelectAgent={setSelectedAgent}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
