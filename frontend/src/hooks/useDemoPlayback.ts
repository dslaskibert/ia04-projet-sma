import { useCallback, useEffect, useState } from 'react';
import type { Config, SimulationSnapshot } from '../types';
import type { PresetId } from '../utils/configPresets';
import {
  checkDemoCompatibility,
  createInitialPlaybackState,
  loadDemoSnapshots,
  pausePlayback,
  playPlayback,
  resetPlayback,
  setPlaybackSpeed,
  stepPlayback,
} from '../utils/snapshotPlayback';
import type {
  DemoCompatibilityResult,
  PlaybackSpeedMs,
  PlaybackState,
} from '../utils/snapshotPlayback';

interface LoadedSequenceState {
  presetId: PresetId | null;
  snapshots: SimulationSnapshot[];
  error: string | null;
}

export interface DemoPlaybackResult {
  compatibility: DemoCompatibilityResult;
  loading: boolean;
  error: string | null;
  currentSnapshot: SimulationSnapshot | null;
  previousSnapshot: SimulationSnapshot | null;
  playback: PlaybackState;
  play: () => void;
  pause: () => void;
  stepNext: () => void;
  reset: () => void;
  setSpeed: (speedMs: PlaybackSpeedMs) => void;
}

export function useDemoPlayback(
  presetId: PresetId,
  config: Config,
): DemoPlaybackResult {
  const compatibility = checkDemoCompatibility(presetId, config);

  const [loaded, setLoaded] = useState<LoadedSequenceState>({
    presetId: null,
    snapshots: [],
    error: null,
  });

  const [playbackEntry, setPlaybackEntry] = useState<{
    key: string;
    state: PlaybackState;
  }>(() => ({
    key: '',
    state: createInitialPlaybackState(0, 1000),
  }));

  useEffect(() => {
    if (!compatibility.compatible) {
      return;
    }
    let cancelled = false;

    loadDemoSnapshots(compatibility.presetId)
      .then((snapshots) => {
        if (!cancelled) {
          setLoaded({
            presetId: compatibility.presetId,
            snapshots,
            error: null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({
            presetId: compatibility.presetId,
            snapshots: [],
            error:
              'Impossible de charger la séquence de snapshots de démonstration.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [compatibility.compatible, compatibility.presetId]);

  const isLoadedForCurrent =
    compatibility.compatible && loaded.presetId === compatibility.presetId;

  const activeSnapshots = isLoadedForCurrent ? loaded.snapshots : [];
  const activeKey = isLoadedForCurrent
    ? `${compatibility.presetId}:${activeSnapshots.length}`
    : 'none';

  const playback: PlaybackState =
    playbackEntry.key === activeKey
      ? playbackEntry.state
      : createInitialPlaybackState(
          activeSnapshots.length,
          playbackEntry.state.speedMs,
        );

  // Minuteur unique actif uniquement pendant la lecture locale
  useEffect(() => {
    if (!isLoadedForCurrent || playback.status !== 'playing') {
      return;
    }

    const timerId = window.setInterval(() => {
      setPlaybackEntry((prev) => {
        const base =
          prev.key === activeKey
            ? prev.state
            : createInitialPlaybackState(
                activeSnapshots.length,
                prev.state.speedMs,
              );
        return { key: activeKey, state: stepPlayback(base) };
      });
    }, playback.speedMs);

    return () => window.clearInterval(timerId);
  }, [
    isLoadedForCurrent,
    playback.status,
    playback.speedMs,
    activeKey,
    activeSnapshots.length,
  ]);

  const updatePlayback = useCallback(
    (updater: (current: PlaybackState) => PlaybackState) => {
      setPlaybackEntry((prev) => {
        const base =
          prev.key === activeKey
            ? prev.state
            : createInitialPlaybackState(
                activeSnapshots.length,
                prev.state.speedMs,
              );
        return { key: activeKey, state: updater(base) };
      });
    },
    [activeKey, activeSnapshots.length],
  );

  const play = useCallback(() => updatePlayback(playPlayback), [updatePlayback]);
  const pause = useCallback(
    () => updatePlayback(pausePlayback),
    [updatePlayback],
  );
  const stepNext = useCallback(
    () => updatePlayback((s) => stepPlayback(pausePlayback(s))),
    [updatePlayback],
  );
  const reset = useCallback(
    () => updatePlayback(resetPlayback),
    [updatePlayback],
  );
  const setSpeed = useCallback(
    (speedMs: PlaybackSpeedMs) =>
      updatePlayback((s) => setPlaybackSpeed(s, speedMs)),
    [updatePlayback],
  );

  const currentSnapshot =
    activeSnapshots.length > 0
      ? (activeSnapshots[playback.currentIndex] ?? null)
      : null;
  const previousSnapshot =
    playback.currentIndex > 0
      ? (activeSnapshots[playback.currentIndex - 1] ?? null)
      : null;

  return {
    compatibility,
    loading: compatibility.compatible && !isLoadedForCurrent,
    error: isLoadedForCurrent ? loaded.error : null,
    currentSnapshot,
    previousSnapshot,
    playback,
    play,
    pause,
    stepNext,
    reset,
    setSpeed,
  };
}
