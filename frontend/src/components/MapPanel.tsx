import { useMemo, useState } from 'react';
import type { MapDefinition, SimulationSnapshot } from '../types';
import type { AgentSelection } from '../utils/agentInspection';
import {
  clampZoom,
  createFittedCamera,
  indexMapDefinition,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../utils/mapGeometry';
import type { CameraState, IndexedMap } from '../utils/mapGeometry';
import type { MapAttribution } from '../utils/mapLoader';
import { Legend } from './Legend';
import { MapCanvas } from './MapCanvas';

interface MapPanelProps {
  map: MapDefinition | null;
  snapshot?: SimulationSnapshot | null;
  previousSnapshot?: SimulationSnapshot | null;
  selectedAgent?: AgentSelection | null;
  onSelectAgent?: (selection: AgentSelection | null) => void;
  title?: string;
  subtitle?: string;
  attribution?: MapAttribution;
  loading?: boolean;
  error?: string | null;
}

const BUTTON_ZOOM_STEP = 1.25;

export function MapPanel({
  map,
  snapshot = null,
  previousSnapshot = null,
  selectedAgent = null,
  onSelectAgent,
  title = 'Réseau routier',
  subtitle = 'Mode démonstration · moteur non connecté',
  attribution,
  loading = false,
  error = null,
}: MapPanelProps) {
  const indexedMap = useMemo<IndexedMap | null>(
    () => (map ? indexMapDefinition(map) : null),
    [map],
  );

  const [cameraEntry, setCameraEntry] = useState<{
    map: IndexedMap | null;
    camera: CameraState;
  }>(() => ({
    map: indexedMap,
    camera: createFittedCamera(indexedMap?.bounds ?? null),
  }));

  const camera =
    cameraEntry.map === indexedMap
      ? cameraEntry.camera
      : createFittedCamera(indexedMap?.bounds ?? null);

  const setCamera = (nextCamera: CameraState) => {
    setCameraEntry({ map: indexedMap, camera: nextCamera });
  };

  const hasGeometry = Boolean(indexedMap?.bounds);

  const handleZoomIn = () => {
    if (!hasGeometry) {
      return;
    }
    setCamera({
      ...camera,
      zoom: clampZoom(camera.zoom * BUTTON_ZOOM_STEP),
    });
  };

  const handleZoomOut = () => {
    if (!hasGeometry) {
      return;
    }
    setCamera({
      ...camera,
      zoom: clampZoom(camera.zoom / BUTTON_ZOOM_STEP),
    });
  };

  const handleResetView = () => {
    setCamera(createFittedCamera(indexedMap?.bounds ?? null));
  };

  const nodeCount = indexedMap?.definition.nodes.length ?? 0;
  const edgeCount = indexedMap?.edges.length ?? 0;

  return (
    <section className="map-panel" aria-label="Zone de la carte">
      <MapCanvas
        indexedMap={indexedMap}
        camera={camera}
        onCameraChange={setCamera}
        snapshot={snapshot}
        previousSnapshot={previousSnapshot}
        selectedAgent={selectedAgent}
        onSelectAgent={onSelectAgent}
        ariaLabel={`Carte du réseau routier — ${title}`}
      />

      <div className="map-label">
        <b>{title}</b>
        <small>{subtitle}</small>
        {hasGeometry && (
          <small className="map-meta">
            {nodeCount.toLocaleString('fr-FR')} nœuds ·{' '}
            {edgeCount.toLocaleString('fr-FR')} voies · zoom{' '}
            {camera.zoom.toFixed(1).replace('.', ',')}×
            {snapshot
              ? ` · ${snapshot.cars.length} véh. · ${snapshot.stations.length} st.`
              : ''}
          </small>
        )}
      </div>

      {attribution && (
        <div className="map-attribution">
          <a href={attribution.url} target="_blank" rel="noreferrer">
            {attribution.label}
          </a>
        </div>
      )}

      {loading && (
        <div className="map-placeholder" role="status">
          <p>
            <strong>Chargement de la carte…</strong>
          </p>
        </div>
      )}

      {!loading && error && (
        <div className="map-placeholder" role="alert">
          <p>
            <strong>Erreur de chargement</strong>
          </p>
          <p className="hint">{error}</p>
        </div>
      )}

      {!loading && !error && !hasGeometry && (
        <div className="map-placeholder" role="status">
          <p>
            <strong>Aucune géométrie cartographique à afficher</strong>
          </p>
          <p className="hint">
            Vérifiez les dimensions de la carte dans l’onglet Configuration.
          </p>
        </div>
      )}

      <Legend />

      <div className="map-zoom" aria-label="Contrôles de la carte">
        <button
          type="button"
          onClick={handleResetView}
          disabled={!hasGeometry}
          aria-label="Recentrer la carte"
          title="Recentrer et ajuster la carte"
        >
          Recentrer
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={!hasGeometry || camera.zoom <= MIN_ZOOM}
          aria-label="Dézoomer"
          title="Dézoomer"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={!hasGeometry || camera.zoom >= MAX_ZOOM}
          aria-label="Zoomer"
          title="Zoomer"
        >
          +
        </button>
      </div>
    </section>
  );
}
