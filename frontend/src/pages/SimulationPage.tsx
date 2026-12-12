import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import { useDemoMap } from '../hooks/useDemoMap';
import { useDemoPlayback } from '../hooks/useDemoPlayback';
import type { Config } from '../types';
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

  const playbackAvailable =
    compatibility.compatible &&
    !snapshotsLoading &&
    !snapshotsError &&
    currentSnapshot !== null;

  const mapSubtitle = !compatibility.compatible
    ? 'Configuration personnalisée · géométrie seule (sans agents)'
    : compatibility.meta.excerptNote ?? descriptor.subtitle;

  return (
    <div>
      <SimulationToolbar
        available={playbackAvailable}
        tick={currentSnapshot?.simulation.tick ?? null}
        simulationStatus={currentSnapshot?.simulation.status ?? null}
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
          snapshot={compatibility.compatible ? currentSnapshot : null}
          previousSnapshot={compatibility.compatible ? previousSnapshot : null}
          title={descriptor.title}
          subtitle={mapSubtitle}
          attribution={descriptor.attribution}
          loading={mapLoading}
          error={mapError}
        />
        <aside className="sim-aside">
          <StatsPanel statistiques={null} />
          <InspectorPanel />
          <footer className="aside-footer">
            Mode démonstration locale · snapshots réels du moteur Go (non
            connecté)
          </footer>
        </aside>
      </main>
    </div>
  );
}
