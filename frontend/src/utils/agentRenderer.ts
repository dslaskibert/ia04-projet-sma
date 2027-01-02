/**
 * Rendu Canvas 2D des agents (véhicules et stations de recharge) selon
 * la référence visuelle V4 et la palette du projet, avec mise en évidence
 * discrète au survol et à la sélection.
 */

import type { CarStatus, PumpStatus } from '../types';
import type { AgentSelection } from './agentInspection';
import type { AgentScene, ResolvedCar, ResolvedStation } from './agentLayout';
import { computeBaseScale, worldToCanvas } from './mapGeometry';
import type {
  CameraState,
  IndexedMap,
  ViewportSize,
  WorldPoint,
} from './mapGeometry';

export const CAR_STATUS_COLORS: Record<CarStatus, string> = {
  moving: '#3979a5',
  to_station: '#775b9b',
  queued: '#d69b31',
  charging: '#38845b',
  stranded: '#b74b43',
  arrived: '#8b948a',
};

export const PUMP_STATUS_COLORS: Record<PumpStatus, string> = {
  available: '#a6d9b8',
  occupied: '#38845b',
  broken: '#b74b43',
};

export interface AgentRenderInteraction {
  hovered?: AgentSelection | null;
  selected?: AgentSelection | null;
}

const LABEL_FONT = '600 10px "GitLab Sans", Arial, sans-serif';
const STATION_LABEL_FONT = '600 11px "GitLab Sans", Arial, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.rect(x, y, width, height);
  }
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx + size * 0.12, cy - size * 0.52);
  ctx.lineTo(cx - size * 0.34, cy + size * 0.06);
  ctx.lineTo(cx - size * 0.02, cy + size * 0.06);
  ctx.lineTo(cx - size * 0.14, cy + size * 0.54);
  ctx.lineTo(cx + size * 0.34, cy - size * 0.06);
  ctx.lineTo(cx + size * 0.02, cy - size * 0.06);
  ctx.closePath();
  ctx.fill();
}

function drawStation(
  ctx: CanvasRenderingContext2D,
  item: ResolvedStation,
  isHovered: boolean,
  isSelected: boolean,
): void {
  const { screenPos, station, isOutOfService, queueLength } = item;
  const x = screenPos.x;
  const y = screenPos.y;
  const isActive = isHovered || isSelected;

  ctx.save();

  // Halo discret au survol ou à la sélection
  if (isActive) {
    ctx.beginPath();
    ctx.arc(x, y, isSelected ? 21 : 19, 0, Math.PI * 2);
    ctx.fillStyle = isSelected ? '#ffffffe6' : '#ffffffbf';
    ctx.fill();
    ctx.lineWidth = isSelected ? 2.2 : 1.5;
    ctx.strokeStyle = isSelected ? '#263d34' : '#37674e';
    ctx.stroke();
  }

  // Corps principal de la station
  const boxSize = 24;
  const half = boxSize / 2;
  drawRoundedRect(ctx, x - half, y - half, boxSize, boxSize, 4);
  ctx.fillStyle = isOutOfService ? '#7a5350' : '#245b40';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isOutOfService ? '#b74b43' : '#183c2a';
  ctx.stroke();

  // Symbole de recharge électrique vectoriel
  drawLightningBolt(ctx, x, y, 16);

  // Barre des bornes individuelles sous la station
  const pumps = station.pumps;
  if (pumps.length > 0) {
    const dotSize = 6;
    const gap = 3;
    const padX = 4;
    const padY = 3;
    const trayW = pumps.length * dotSize + (pumps.length - 1) * gap + padX * 2;
    const trayH = dotSize + padY * 2;
    const trayX = x - trayW / 2;
    const trayY = y + half + 3;

    drawRoundedRect(ctx, trayX, trayY, trayW, trayH, 2);
    ctx.fillStyle = '#fffef7';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = isSelected ? '#263d34' : '#aab5a6';
    ctx.stroke();

    for (let i = 0; i < pumps.length; i++) {
      const px = trayX + padX + i * (dotSize + gap);
      const py = trayY + padY;
      const pumpStatus = pumps[i].status;
      ctx.fillStyle = PUMP_STATUS_COLORS[pumpStatus] ?? PUMP_STATUS_COLORS.available;
      ctx.fillRect(px, py, dotSize, dotSize);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = '#26332e';
      ctx.strokeRect(px, py, dotSize, dotSize);
    }
  }

  // Étiquette d'identification + compteur de file au-dessus de la station
  ctx.font = STATION_LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const statusSuffix = isOutOfService
    ? ' · Hors service'
    : queueLength > 0
      ? ` · ${queueLength} en file`
      : '';
  const text = `${station.id}${statusSuffix}`;
  const labelW = ctx.measureText(text).width + 10;
  const labelH = 16;
  const labelY = y - half - (isSelected ? 15 : 13);

  drawRoundedRect(ctx, x - labelW / 2, labelY - labelH / 2, labelW, labelH, 3);
  if (isSelected) {
    ctx.fillStyle = '#263d34';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#263d34';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
  } else {
    ctx.fillStyle = isOutOfService ? '#fdf4f3' : '#fffef7';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = isHovered
      ? '#37674e'
      : isOutOfService
        ? '#b74b43'
        : queueLength > 0
          ? '#d69b31'
          : '#aab5a6';
    ctx.stroke();
    ctx.fillStyle = isOutOfService ? '#93362f' : '#26332e';
  }
  ctx.fillText(text, x, labelY + 0.5);

  ctx.restore();
}

function drawCar(
  ctx: CanvasRenderingContext2D,
  item: ResolvedCar,
  scale: number,
  showLabel: boolean,
  isHovered: boolean,
  isSelected: boolean,
): void {
  const { car, screenPos, angleRad } = item;
  const color = CAR_STATUS_COLORS[car.status] ?? CAR_STATUS_COLORS.moving;
  const isActive = isHovered || isSelected;

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);

  // Halo discret au survol ou à la sélection (fidèle au HTML V4)
  if (isActive) {
    const haloRadius = Math.max(15, Math.round(21 * scale));
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.fillStyle = isSelected ? '#ffffffe6' : '#ffffffc4';
    ctx.fill();
    ctx.lineWidth = isSelected ? 2.2 : 1.5;
    ctx.strokeStyle = isSelected ? '#263d34' : '#37674e';
    ctx.stroke();
  }

  // Corps orienté du véhicule vu de dessus (fidèle à la référence V4)
  ctx.save();
  ctx.scale(scale, scale);
  ctx.rotate(angleRad);

  // 4 roues
  ctx.fillStyle = '#252d2a';
  ctx.fillRect(-9, -11, 3, 6);
  ctx.fillRect(6, -11, 3, 6);
  ctx.fillRect(-9, 6, 3, 6);
  ctx.fillRect(6, 6, 3, 6);

  // Carrosserie
  drawRoundedRect(ctx, -8, -16, 16, 32, 5);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#26332e';
  ctx.stroke();

  // Pare-brise avant
  ctx.fillStyle = '#dcebf0';
  drawRoundedRect(ctx, -5, -9, 10, 7, 2);
  ctx.fill();

  // Toit
  ctx.fillStyle = '#ffffff55';
  ctx.fillRect(-5, 0, 10, 7);

  // Lunette arrière
  ctx.fillStyle = '#b9d0d8';
  ctx.fillRect(-5, 9, 10, 3);

  // Phares avant
  ctx.fillStyle = '#fff5c9';
  ctx.fillRect(-6, -14, 4, 2);
  ctx.fillRect(2, -14, 4, 2);

  // Feux arrière
  ctx.fillStyle = '#a52d32';
  ctx.fillRect(-6, 13, 4, 2);
  ctx.fillRect(2, 13, 4, 2);

  ctx.restore();

  // Étiquette horizontale (toujours affichée si survolé ou sélectionné)
  if (showLabel || isActive) {
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelW = ctx.measureText(car.id).width + 8;
    const labelH = 14;
    const labelY = -Math.round(24 * scale) - (isActive ? 6 : 4);

    drawRoundedRect(
      ctx,
      -labelW / 2,
      labelY - labelH / 2,
      labelW,
      labelH,
      3,
    );
    ctx.fillStyle = isSelected ? '#263d34' : '#fffffff2';
    ctx.fill();
    ctx.lineWidth = isActive ? 1 : 0.8;
    ctx.strokeStyle = isSelected
      ? '#263d34'
      : isHovered
        ? '#37674e'
        : '#aab5a6';
    ctx.stroke();

    ctx.fillStyle = isSelected ? '#ffffff' : '#26332e';
    ctx.fillText(car.id, 0, labelY + 0.5);
  }

  ctx.restore();
}

/**
 * Trace le trajet restant du véhicule sélectionné, avec un repère à l'arrivée.
 * À appeler avant renderAgentsCanvas pour que les agents restent au-dessus.
 */
export function renderCarRoute(
  ctx: CanvasRenderingContext2D,
  points: readonly WorldPoint[],
  status: CarStatus,
  indexedMap: IndexedMap,
  camera: CameraState,
  viewport: ViewportSize,
  dpr: number = 1,
): void {
  if (points.length < 2) {
    return;
  }
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const baseScale = computeBaseScale(indexedMap.bounds, viewport);
  const screen = points.map((point) =>
    worldToCanvas(point, camera, baseScale, viewport),
  );
  const color = CAR_STATUS_COLORS[status] ?? CAR_STATUS_COLORS.moving;

  ctx.save();
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(screen[0].x, screen[0].y);
  for (let i = 1; i < screen.length; i++) {
    ctx.lineTo(screen[i].x, screen[i].y);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.5;
  ctx.stroke();

  const end = screen[screen.length - 1];
  ctx.beginPath();
  ctx.arc(end.x, end.y, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

export function renderAgentsCanvas(
  ctx: CanvasRenderingContext2D,
  scene: AgentScene,
  dpr: number = 1,
  interaction?: AgentRenderInteraction,
): void {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);

  const hovered = interaction?.hovered ?? null;
  const selected = interaction?.selected ?? null;

  // 1. Stations (la station sélectionnée est dessinée en dernier pour rester lisible)
  let selectedStation: ResolvedStation | null = null;
  for (const station of scene.stations) {
    const isSel =
      selected?.kind === 'station' && selected.id === station.station.id;
    if (isSel) {
      selectedStation = station;
      continue;
    }
    const isHov =
      hovered?.kind === 'station' && hovered.id === station.station.id;
    drawStation(ctx, station, isHov, false);
  }
  if (selectedStation) {
    const isHov =
      hovered?.kind === 'station' && hovered.id === selectedStation.station.id;
    drawStation(ctx, selectedStation, isHov, true);
  }

  // 2. Véhicules (le véhicule sélectionné ou survolé passe au-dessus des autres)
  let highlightedCar: {
    item: ResolvedCar;
    isHovered: boolean;
    isSelected: boolean;
  } | null = null;

  for (const car of scene.cars) {
    const isSel = selected?.kind === 'car' && selected.id === car.car.id;
    const isHov = hovered?.kind === 'car' && hovered.id === car.car.id;
    if (isSel || (isHov && highlightedCar === null)) {
      if (highlightedCar) {
        drawCar(
          ctx,
          highlightedCar.item,
          scene.carScale,
          scene.showCarLabels,
          highlightedCar.isHovered,
          highlightedCar.isSelected,
        );
      }
      highlightedCar = { item: car, isHovered: isHov, isSelected: isSel };
      continue;
    }
    drawCar(ctx, car, scene.carScale, scene.showCarLabels, isHov, false);
  }

  if (highlightedCar) {
    drawCar(
      ctx,
      highlightedCar.item,
      scene.carScale,
      scene.showCarLabels,
      highlightedCar.isHovered,
      highlightedCar.isSelected,
    );
  }
}
