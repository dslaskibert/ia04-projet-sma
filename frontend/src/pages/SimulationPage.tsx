import { useEffect, useState } from 'react';
import { HistoryNavigationBar } from '../components/HistoryNavigationBar';
import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import { useDemoMap } from '../hooks/useDemoMap';
import type { SimulationResultsController } from '../hooks/useSimulationResults';
import type { Config } from '../types';
import { resolveSelectedAgent } from '../utils/agentInspection';
import type { AgentSelection } from '../utils/agentInspection';
import type { PresetId } from '../utils/configPresets';

interface SimulationPageProps {
  presetId: PresetId;
  config: Config;
  results: SimulationResultsController;
  onResetPreset: () => void;
}

export function SimulationPage({
  presetId,
  config,
  results,
  onResetPreset,
}: SimulationPageProps) {
  const { descriptor, map, loading: mapLoading, error: mapError } = useDemoMap(
    config.Map,
  );
  const {
    source,
    streamStatus,
    compatibility,
    loading: snapshotsLoading,
    error: snapshotsError,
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
    messagesReceived,
    isViewingLatest,
    isCompleted,
    playback,
    play,
    pause,
    stepNext,
    reset,
    setSpeed,
    selectIndex,
    stepHistoryPrev,
    stepHistoryNext,
    followLatest,
  } = results;

  const isDemoMode = source === 'demo';
  const isResultAvailable = isDemoMode ? compatibility.compatible : true;

  const selectionContextKey = `${source}:${results.history.runId}:${presetId}:${isResultAvailable ? 'ok' : 'custom'}`;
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

  const activeSnapshot = isResultAvailable ? currentSnapshot : null;
  const activePreviousSnapshot = isResultAvailable ? previousSnapshot : null;

  const playbackAvailable =
    isResultAvailable &&
    !snapshotsLoading &&
    !snapshotsError &&
    activeSnapshot !== null;

  const resolvedSelection = resolveSelectedAgent(
    selectedAgent,
    activeSnapshot,
    isResultAvailable ? statistiquesVoitures : null,
    isResultAvailable ? statistiquesStations : null,
  );

  const mapSubtitle =
    isDemoMode && !compatibility.compatible
      ? 'Configuration personnalisée · géométrie seule (sans agents)'
      : isDemoMode
        ? (compatibility.meta.excerptNote ?? descriptor.subtitle)
        : descriptor.subtitle;

  return (
    <div>
      <SimulationToolbar
        source={source}
        streamStatus={streamStatus}
        available={playbackAvailable}
        tick={viewedTick}
        latestTick={latestTick}
        isViewingLatest={isViewingLatest}
        simulationStatus={activeSnapshot?.simulation.status ?? null}
        playbackStatus={playback.status}
        currentIndex={playback.currentIndex}
        totalSnapshots={playback.totalSnapshots}
        speedMs={playback.speedMs}
        unavailableReason={
          isDemoMode && !compatibility.compatible
            ? 'Configuration personnalisée (sans démo)'
            : snapshotsLoading
              ? 'Chargement de la démonstration…'
              : snapshotsError
        }
        onPlay={play}
        onPause={pause}
        onStepNext={stepNext}
        onReset={reset}
        onSpeedChange={setSpeed}
      />

      <HistoryNavigationBar
        available={playbackAvailable}
        viewedTick={viewedTick}
        latestTick={latestTick}
        viewedIndex={viewedIndex}
        uniqueTicksCount={uniqueTicksCount}
        messagesReceived={messagesReceived}
        isViewingLatest={isViewingLatest}
        isCompleted={isCompleted}
        onSelectIndex={selectIndex}
        onStepPrevious={stepHistoryPrev}
        onStepNext={stepHistoryNext}
        onFollowLatest={followLatest}
      />

      {isDemoMode && !compatibility.compatible && (
        <div className="demo-notice-bar" role="status">
          <span>{compatibility.reason}</span>
          <button
            type="button"
            className="btn-secondary-small"
            onClick={onResetPreset}
          >
            Restaurer le scénario de référence
          </button>
        </div>
      )}

      {isResultAvailable && snapshotsError && (
        <div className="demo-notice-bar demo-notice-error" role="alert">
          <span>{snapshotsError}</span>
        </div>
      )}

      <main className="sim-main">
        <MapPanel
          map={map}
          snapshot={activeSnapshot}
          previousSnapshot={activePreviousSnapshot}
          selectedAgent={selectedAgent}
          onSelectAgent={setSelectedAgent}
          title={descriptor.title}
          subtitle={mapSubtitle}
          attribution={descriptor.attribution}
          loading={mapLoading}
          error={mapError}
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
            statistiques={isResultAvailable ? statistiques : null}
            statistiquesCumulees={
              isResultAvailable ? statistiquesCumulees : null
            }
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
          <footer className="aside-footer">
            {isDemoMode
              ? 'Mode démonstration locale · résultats réels du moteur et du backend Go (hors ligne)'
              : 'Mode connecté · résultats reçus depuis le backend Go'}
          </footer>
        </aside>
      </main>
    </div>
  );
}
