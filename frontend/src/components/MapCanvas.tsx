import { useEffect, useMemo, useRef, useState } from 'react';
import type { SimulationSnapshot } from '../types';
import {
  areAgentSelectionsEqual,
  isClickGesture,
} from '../utils/agentInspection';
import type { AgentSelection } from '../utils/agentInspection';
import {
  computeAgentScene,
  findAgentHitAtPoint,
} from '../utils/agentLayout';
import { renderAgentsCanvas } from '../utils/agentRenderer';
import {
  computeBaseScale,
  findEdgeHitAtPoint,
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
  selectedAgent?: AgentSelection | null;
  onSelectAgent?: (selection: AgentSelection | null) => void;
  ariaLabel?: string;
}

interface HoverTooltipState {
  agent: AgentSelection;
  x: number;
  y: number;
}

const WHEEL_ZOOM_FACTOR = 1.15;

export function MapCanvas({
  indexedMap,
  camera,
  onCameraChange,
  onViewportChange,
  snapshot = null,
  previousSnapshot = null,
  selectedAgent = null,
  onSelectAgent,
  ariaLabel = 'Carte du réseau routier',
}: MapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewport, setViewport] = useState<ViewportSize>({ width: 0, height: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredAgent, setHoveredAgent] = useState<AgentSelection | null>(null);
  const [tooltip, setTooltip] = useState<HoverTooltipState | null>(null);

  const agentScene = useMemo(() => {
    if (
      !indexedMap ||
      !snapshot ||
      viewport.width <= 0 ||
      viewport.height <= 0 ||
      !validateSnapshotMapCompatibility(snapshot, indexedMap).compatible
    ) {
      return null;
    }
    return computeAgentScene(
      snapshot,
      previousSnapshot,
      indexedMap,
      camera,
      viewport,
    );
  }, [indexedMap, snapshot, previousSnapshot, camera, viewport]);

  const hitTargets = agentScene?.hitTargets ?? [];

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

  const pointerRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    hasDragged: boolean;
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
  // 2) couche dynamique des agents (stations puis véhicules) avec survol/sélection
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
        renderMapCanvas(ctx, indexedMap, camera, viewport, dpr, {
          disabledEdges: snapshot?.disabledEdges,
          hoveredEdge: hoveredAgent?.kind === 'edge' ? hoveredAgent : null,
          selectedEdge: selectedAgent?.kind === 'edge' ? selectedAgent : null,
        });

        if (agentScene) {
          renderAgentsCanvas(ctx, agentScene, dpr, {
            hovered: hoveredAgent,
            selected: selectedAgent,
          });
        }
      } else {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#e1e7d8';
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    indexedMap,
    camera,
    viewport,
    snapshot?.disabledEdges,
    agentScene,
    hoveredAgent,
    selectedAgent,
  ]);

  const getLocalPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      (event.pointerType === 'mouse' && event.button !== 0) ||
      !indexedMap?.bounds
    ) {
      return;
    }
    pointerRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      hasDragged: false,
    };
    setTooltip(null);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pointer = pointerRef.current;

    if (pointer && pointer.pointerId === event.pointerId && indexedMap?.bounds) {
      if (
        !pointer.hasDragged &&
        !isClickGesture(
          pointer.startX,
          pointer.startY,
          event.clientX,
          event.clientY,
        )
      ) {
        pointer.hasDragged = true;
        setIsDragging(true);
        setTooltip(null);
      }

      if (pointer.hasDragged) {
        const deltaX = event.clientX - pointer.lastX;
        const deltaY = event.clientY - pointer.lastY;
        pointer.lastX = event.clientX;
        pointer.lastY = event.clientY;

        if (deltaX !== 0 || deltaY !== 0) {
          const baseScale = computeBaseScale(indexedMap.bounds, viewport);
          onCameraChange(
            panCameraByScreenDelta(camera, deltaX, deltaY, baseScale),
          );
        }
        return;
      }
      return;
    }

    // Survol à la souris uniquement (les appareils tactiles n'ont pas de survol persistant)
    if (event.pointerType !== 'mouse' || !snapshot) {
      return;
    }

    const local = getLocalPoint(event);
    const hit = findAgentHitAtPoint(hitTargets, local);
    let nextHover: AgentSelection | null = hit
      ? { kind: hit.kind, id: hit.id }
      : null;

    if (!nextHover && indexedMap?.bounds) {
      const edgeHit = findEdgeHitAtPoint(indexedMap, camera, viewport, local);
      if (edgeHit) {
        nextHover = {
          kind: 'edge',
          id: edgeHit.edge.id,
          fromNodeId: edgeHit.edge.fromNodeId,
          toNodeId: edgeHit.edge.toNodeId,
        };
      }
    }

    setHoveredAgent((prev) =>
      areAgentSelectionsEqual(prev, nextHover) ? prev : nextHover,
    );

    if (nextHover && !areAgentSelectionsEqual(nextHover, selectedAgent)) {
      const clampedX = Math.max(8, Math.min(local.x + 14, local.width - 210));
      const clampedY = Math.max(8, local.y - 34);
      setTooltip({ agent: nextHover, x: clampedX, y: clampedY });
    } else {
      setTooltip(null);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) {
      return;
    }
    const wasDrag = pointer.hasDragged;
    pointerRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);

    if (!wasDrag && onSelectAgent && snapshot) {
      const local = getLocalPoint(event);
      const hit = findAgentHitAtPoint(hitTargets, local);
      if (hit) {
        onSelectAgent({ kind: hit.kind, id: hit.id });
      } else if (indexedMap?.bounds) {
        const edgeHit = findEdgeHitAtPoint(indexedMap, camera, viewport, local);
        if (edgeHit) {
          onSelectAgent({
            kind: 'edge',
            id: edgeHit.edge.id,
            fromNodeId: edgeHit.edge.fromNodeId,
            toNodeId: edgeHit.edge.toNodeId,
          });
        } else {
          onSelectAgent(null);
        }
      } else {
        onSelectAgent(null);
      }
    }
  };

  const handlePointerCancel = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) {
      return;
    }
    pointerRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);
  };

  const handlePointerLeave = () => {
    if (!pointerRef.current) {
      setHoveredAgent(null);
      setTooltip(null);
    }
  };

  const canInteract = Boolean(indexedMap?.bounds);
  const showPointerCursor = Boolean(hoveredAgent) && !isDragging;

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`map-canvas${canInteract ? ' is-interactive' : ''}${showPointerCursor ? ' is-hovering-agent' : ''}${isDragging ? ' is-dragging' : ''}`}
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
      />
      {tooltip && !isDragging && (
        <div
          className="map-tooltip"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
          aria-hidden="true"
        >
          {tooltip.agent.kind === 'edge'
            ? `Route ${tooltip.agent.fromNodeId} ↔ ${tooltip.agent.toNodeId}`
            : tooltip.agent.id}{' '}
          · Cliquer pour inspecter
        </div>
      )}
    </>
  );
}
