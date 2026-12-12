import { useEffect, useRef, useState } from 'react';
import type { SimulationSnapshot } from '../types';
import { computeAgentScene } from '../utils/agentLayout';
import type { AgentHitTarget } from '../utils/agentLayout';
import { renderAgentsCanvas } from '../utils/agentRenderer';
import {
  computeBaseScale,
  panCameraByScreenDelta,
  zoomCameraAtPoint,
} from '../utils/mapGeometry';
import type { CameraState, IndexedMap, ViewportSize } from '../utils/mapGeometry';
import { renderMapCanvas } from '../utils/mapRenderer';
import { validateSnapshotMapCompatibility } from '../utils/snapshotPlayback';

interface MapCanvasProps {
  indexedMap: IndexedMap | null;
  camera: CameraState;
  onCameraChange: (nextCamera: CameraState) => void;
  onViewportChange?: (viewport: ViewportSize) => void;
  snapshot?: SimulationSnapshot | null;
  previousSnapshot?: SimulationSnapshot | null;
  ariaLabel?: string;
}

const WHEEL_ZOOM_FACTOR = 1.15;

export function MapCanvas({
  indexedMap,
  camera,
  onCameraChange,
  onViewportChange,
  snapshot = null,
  previousSnapshot = null,
  ariaLabel = 'Carte du réseau routier',
}: MapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitTargetsRef = useRef<AgentHitTarget[]>([]);
  const [viewport, setViewport] = useState<ViewportSize>({ width: 0, height: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // Refs pour éviter de réattacher l'écouteur wheel à chaque changement de caméra
  const cameraRef = useRef(camera);
  const indexedMapRef = useRef(indexedMap);
  const viewportRef = useRef(viewport);
  const onCameraChangeRef = useRef(onCameraChange);

  useEffect(() => {
    cameraRef.current = camera;
    indexedMapRef.current = indexedMap;
    viewportRef.current = viewport;
    onCameraChangeRef.current = onCameraChange;
  }, [camera, indexedMap, viewport, onCameraChange]);

  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  // Observation réactive de la taille du conteneur
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(0, Math.round(rect.width));
      const height = Math.max(0, Math.round(rect.height));

      setViewport((prev) => {
        if (prev.width === width && prev.height === height) {
          return prev;
        }
        return { width, height };
      });
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(canvas);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    if (viewport.width > 0 && viewport.height > 0) {
      onViewportChange?.(viewport);
    }
  }, [viewport, onViewportChange]);

  // Zoom molette non passif centré sur le point sous le curseur
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      const currentMap = indexedMapRef.current;
      const currentViewport = viewportRef.current;
      if (!currentMap || !currentMap.bounds || currentViewport.width <= 0) {
        return;
      }

      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const anchor = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const baseScale = computeBaseScale(currentMap.bounds, currentViewport);
      const currentCamera = cameraRef.current;
      const factor =
        event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR;

      const nextCamera = zoomCameraAtPoint(
        currentCamera,
        currentCamera.zoom * factor,
        anchor,
        baseScale,
        currentViewport,
      );
      onCameraChangeRef.current(nextCamera);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, []);

  // Rendu à la demande via requestAnimationFrame :
  // 1) géométrie statique (Path2D mis en cache)
  // 2) couche dynamique des agents (stations puis véhicules)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || viewport.width <= 0 || viewport.height <= 0) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const targetWidth = Math.round(viewport.width * dpr);
      const targetHeight = Math.round(viewport.height * dpr);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      if (indexedMap) {
        renderMapCanvas(ctx, indexedMap, camera, viewport, dpr);

        if (
          snapshot &&
          validateSnapshotMapCompatibility(snapshot, indexedMap).compatible
        ) {
          const scene = computeAgentScene(
            snapshot,
            previousSnapshot,
            indexedMap,
            camera,
            viewport,
          );
          renderAgentsCanvas(ctx, scene, dpr);
          hitTargetsRef.current = scene.hitTargets;
        } else {
          hitTargetsRef.current = [];
        }
      } else {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#e1e7d8';
        ctx.fillRect(0, 0, viewport.width, viewport.height);
        hitTargetsRef.current = [];
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [indexedMap, camera, viewport, snapshot, previousSnapshot]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !indexedMap?.bounds) {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !indexedMap?.bounds) {
      return;
    }

    const deltaX = event.clientX - drag.lastX;
    const deltaY = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;

    if (deltaX === 0 && deltaY === 0) {
      return;
    }

    const baseScale = computeBaseScale(indexedMap.bounds, viewport);
    onCameraChange(
      panCameraByScreenDelta(camera, deltaX, deltaY, baseScale),
    );
  };

  const endDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);
  };

  const canInteract = Boolean(indexedMap?.bounds);

  return (
    <canvas
      ref={canvasRef}
      className={`map-canvas${canInteract ? ' is-interactive' : ''}${isDragging ? ' is-dragging' : ''}`}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
