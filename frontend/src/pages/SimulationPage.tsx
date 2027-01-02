import { useEffect, useState } from 'react';
import { HistoryNavigationBar } from '../components/HistoryNavigationBar';
import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import type { SimulationResultsController } from '../hooks/useSimulationResults';
import type { ActiveInfoBoardMode } from '../services/simulationApi';
import type { InfoBoardConfig } from '../types';
import { resolveSelectedAgent } from '../utils/agentInspection';
import type { AgentSelection } from '../utils/agentInspection';

interface SimulationPageProps {
  results: SimulationResultsController;
}

function getInfoBoardModeWarning(
  mode: ActiveInfoBoardMode,
  config: InfoBoardConfig,
): string | null {
  if (mode === 'delayed' && (config.DelayTicks ?? 0) === 0) {
    return 'Mode retardé (delayed) actif avec un délai configuré de 0 tick : aucun retard ne sera appliqué aux informations.';
  }
  if (mode === 'noisy') {
    const queueZero = (config.NoiseQueueStd ?? 0) === 0;
    const priceZero = (config.NoisePriceStd ?? 0) === 0;
    if (queueZero && priceZero) {
      return 'Mode bruité (noisy) actif avec des paramètres de bruit nuls (file et prix à 0) : aucune perturbation ne sera appliquée.';
    }
    if (queueZero) {
      return 'Mode bruité (noisy) actif avec un bruit de file nul (0) : aucune perturbation ne sera appliquée à la taille des files.';
    }
    if (priceZero) {
      return 'Mode bruité (noisy) actif avec un bruit de prix nul (0) : aucune perturbation ne sera appliquée aux prix.';
    }
  }
  return null;
}

export function SimulationPage({ results }: SimulationPageProps) {
  const {
    activeRun,
    isStarting,
    isBackendRunning,
    isEnginePaused,
    isUpdatingPause,
    isCompleted,
    engineTickIntervalMs,
    isUpdatingSpeed,
    infoBoardMode,
    isUpdatingInfoBoard,
    isSpawningCar,
    isMutatingSelection,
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
    toggleEnginePause,
    changeEngineSpeed,
    changeInfoBoardMode,
    addCar,
    removeCar,
    changeStationBreakdown,
    toggleEdge,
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
    activeRun?.map.edges ?? null,
  );

  const infoBoardWarning =
    isBackendRunning && activeRun
      ? getInfoBoardModeWarning(infoBoardMode, activeRun.infoBoardConfig)
      : null;

  return (
    <div>
      <SimulationToolbar
        isBackendRunning={isBackendRunning}
        isEnginePaused={isEnginePaused}
        isUpdatingPause={isUpdatingPause}
        onToggleEnginePause={toggleEnginePause}
        engineTickIntervalMs={engineTickIntervalMs}
        isUpdatingSpeed={isUpdatingSpeed}
        onEngineSpeedChange={changeEngineSpeed}
        infoBoardMode={infoBoardMode}
        isUpdatingInfoBoard={isUpdatingInfoBoard}
        onInfoBoardModeChange={changeInfoBoardMode}
        isSpawningCar={isSpawningCar}
        onAddCar={addCar}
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

      {infoBoardWarning && (
        <div className="demo-notice-bar" role="status">
          <span>{infoBoardWarning}</span>
        </div>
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
          tickDurationMs={isBackendRunning ? engineTickIntervalMs : speedMs}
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
                canControl={isBackendRunning}
                isActionPending={isMutatingSelection}
                onRemoveCar={removeCar}
                onSetStationBreakdown={changeStationBreakdown}
                onToggleEdge={toggleEdge}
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
