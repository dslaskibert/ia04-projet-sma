import { useEffect, useState } from 'react';
import type { MapConfig, MapDefinition } from '../types';
import {
  loadDemoMapDefinition,
  resolveMapDescriptor,
} from '../utils/mapLoader';
import type { MapDescriptor } from '../utils/mapLoader';

interface LoadedMapState {
  key: string;
  map: MapDefinition | null;
  error: string | null;
}

export interface DemoMapResult {
  descriptor: MapDescriptor;
  map: MapDefinition | null;
  loading: boolean;
  error: string | null;
}

export function useDemoMap(mapConfig: MapConfig): DemoMapResult {
  const descriptor = resolveMapDescriptor(mapConfig);
  const [state, setState] = useState<LoadedMapState>({
    key: '',
    map: null,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    loadDemoMapDefinition(mapConfig)
      .then((loaded) => {
        if (!cancelled) {
          setState({ key: descriptor.key, map: loaded, error: null });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            key: descriptor.key,
            map: null,
            error: 'Impossible de charger les données cartographiques.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    descriptor.key,
    mapConfig.Type,
    mapConfig.Width,
    mapConfig.Height,
    mapConfig.NodeSpacingM,
    mapConfig.DataPath,
    mapConfig,
  ]);

  const isCurrent = state.key === descriptor.key;

  return {
    descriptor,
    map: isCurrent ? state.map : null,
    loading: !isCurrent,
    error: isCurrent ? state.error : null,
  };
}
