import { useEffect, useState } from 'react';
import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import { useDemoMap } from '../hooks/useDemoMap';
import { useDemoPlayback } from '../hooks/useDemoPlayback';
import type { Config } from '../types';
import { resolveSelectedAgent } from '../utils/agentInspection';
import type { AgentSelection } from '../utils/agentInspection';
import type { PresetId } from '../utils/configPresets';

interface SimulationPageProps {
  presetId: PresetId;
  config: Config;
  onResetPreset: () => void;
}

export function SimulationPage({
  presetId,
  config,
  onResetPreset,
}: SimulationPageProps) {
  const { descriptor, map, loading: mapLoading, error: mapError } = useDemoMap(
    config.Map,
  );
  const {
    compatibility,
    loading: snapshotsLoading,
    error: snapshotsError,
    currentSnapshot,
    previousSnapshot,
    playback,
    play,
    pause,
    stepNext,
    reset,
    setSpeed,
  } = useDemoPlayback(presetId, config);

  const selectionContextKey = `${presetId}:${compatibility.compatible ? 'demo' : 'custom'}`;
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

  const activeSnapshot = compatibility.compatible ? currentSnapshot : null;
  const activePreviousSnapshot = compatibility.compatible
    ? previousSnapshot
    : null;

  const playbackAvailable =
    compatibility.compatible &&
    !snapshotsLoading &&
    !snapshotsError &&
    activeSnapshot !== null;

  const resolvedSelection = resolveSelectedAgent(
    selectedAgent,
    activeSnapshot,
    null,
    null,
  );

  const mapSubtitle = !compatibility.compatible
    ? 'Configuration personnalisée · géométrie seule (sans agents)'
    : compatibility.meta.excerptNote ?? descriptor.subtitle;

  return (
    <div>
      <SimulationToolbar
        available={playbackAvailable}
        tick={activeSnapshot?.simulation.tick ?? null}
        simulationStatus={activeSnapshot?.simulation.status ?? null}
        playbackStatus={playback.status}
        currentIndex={playback.currentIndex}
        totalSnapshots={playback.totalSnapshots}
        speedMs={playback.speedMs}
        unavailableReason={
          !compatibility.compatible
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

      {!compatibility.compatible && (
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

      {compatibility.compatible && snapshotsError && (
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
          <StatsPanel statistiques={null} />
          {resolvedSelection.status === 'none' && (
            <InspectorPanel
              resolved={resolvedSelection}
              onSelectAgent={setSelectedAgent}
            />
          )}
          <footer className="aside-footer">
            Mode démonstration locale · snapshots réels du moteur Go (non
            connecté)
          </footer>
        </aside>
      </main>
    </div>
  );
}
