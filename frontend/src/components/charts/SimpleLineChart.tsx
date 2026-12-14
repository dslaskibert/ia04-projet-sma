import { useState } from 'react';
import type { ChartSeries } from '../../utils/resultsData';
import { formatDecimalFr, UNAVAILABLE_LABEL } from '../../utils/statsFormatting';

interface SimpleLineChartProps {
  title: string;
  unit: string;
  series: readonly ChartSeries[];
  yMin?: number;
  yMax?: number;
  decimals?: number;
  height?: number;
}

const CHART_WIDTH = 560;
const PADDING = { top: 14, right: 16, bottom: 32, left: 52 };

function computeYDomain(
  series: readonly ChartSeries[],
  fixedMin?: number,
  fixedMax?: number,
): { min: number; max: number; hasData: boolean } {
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (const s of series) {
    for (const pt of s.points) {
      if (pt.value !== null && Number.isFinite(pt.value)) {
        if (pt.value < minVal) minVal = pt.value;
        if (pt.value > maxVal) maxVal = pt.value;
      }
    }
  }

  if (minVal === Infinity) {
    return { min: fixedMin ?? 0, max: fixedMax ?? 1, hasData: false };
  }

  const rawMin = fixedMin ?? Math.min(0, minVal);
  let rawMax = fixedMax ?? maxVal;

  if (rawMax <= rawMin) {
    rawMax = rawMin + (rawMin === 0 ? 1 : Math.abs(rawMin) * 0.2);
  } else if (fixedMax === undefined) {
    rawMax = rawMax + (rawMax - rawMin) * 0.08;
  }

  return { min: rawMin, max: rawMax, hasData: true };
}

function buildXAxisTicks(ticks: readonly number[]): number[] {
  if (ticks.length <= 6) {
    return [...ticks];
  }
  const result: number[] = [];
  const step = Math.ceil((ticks.length - 1) / 5);
  for (let i = 0; i < ticks.length; i += step) {
    result.push(ticks[i]);
  }
  const lastTick = ticks[ticks.length - 1];
  if (result[result.length - 1] !== lastTick) {
    result.push(lastTick);
  }
  return result;
}

/**
 * Graphique linéaire SVG strictement statique :
 * - Lignes droites sans lissage ni animation.
 * - Rupture de segment pour les valeurs nulles / indisponibles (jamais traitées comme 0).
 * - Axe X indexé sur les numéros de ticks réels.
 */
export function SimpleLineChart({
  title,
  unit,
  series,
  yMin,
  yMax,
  decimals = 1,
  height = 210,
}: SimpleLineChartProps) {
  const [hoveredTick, setHoveredTick] = useState<number | null>(null);

  const ticks = series[0]?.points.map((pt) => pt.tick) ?? [];
  const { min: domainMin, max: domainMax, hasData } = computeYDomain(
    series,
    yMin,
    yMax,
  );

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = height - PADDING.top - PADDING.bottom;

  const minTick = ticks.length > 0 ? ticks[0] : 0;
  const maxTick = ticks.length > 0 ? ticks[ticks.length - 1] : 1;
  const tickSpan = maxTick - minTick;

  const xForTick = (tick: number): number => {
    if (tickSpan <= 0) {
      return PADDING.left + plotWidth / 2;
    }
    return PADDING.left + ((tick - minTick) / tickSpan) * plotWidth;
  };

  const yForValue = (value: number): number => {
    const ratio = (value - domainMin) / (domainMax - domainMin);
    return PADDING.top + plotHeight - ratio * plotHeight;
  };

  const yGridValues = [
    domainMin,
    domainMin + (domainMax - domainMin) * 0.25,
    domainMin + (domainMax - domainMin) * 0.5,
    domainMin + (domainMax - domainMin) * 0.75,
    domainMax,
  ];

  const xAxisTicks = buildXAxisTicks(ticks);

  const handlePointerMove = (event: React.MouseEvent<SVGSVGElement>) => {
    if (ticks.length === 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const svgX = ((event.clientX - rect.left) / rect.width) * CHART_WIDTH;
    if (svgX < PADDING.left || svgX > CHART_WIDTH - PADDING.right) {
      setHoveredTick(null);
      return;
    }

    let nearestTick = ticks[0];
    let bestDist = Infinity;
    for (const tick of ticks) {
      const dist = Math.abs(xForTick(tick) - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearestTick = tick;
      }
    }
    setHoveredTick(nearestTick);
  };

  const hoveredIndex =
    hoveredTick !== null ? ticks.indexOf(hoveredTick) : -1;

  const formatVal = (val: number | null): string => {
    if (val === null || !Number.isFinite(val)) {
      return UNAVAILABLE_LABEL;
    }
    const formatted = formatDecimalFr(val, decimals);
    return unit ? `${formatted} ${unit}` : formatted;
  };

  return (
    <figure className="chart-card">
      <div className="chart-header">
        <h4>{title}</h4>
        {unit && <span className="chart-unit">{unit}</span>}
      </div>

      {!hasData ? (
        <p className="hint chart-empty">
          Données indisponibles pour ce graphique.
        </p>
      ) : (
        <>
          <svg
            className="chart-svg"
            viewBox={`0 0 ${CHART_WIDTH} ${height}`}
            role="img"
            aria-label={`${title}${unit ? ` (${unit})` : ''}`}
            onMouseMove={handlePointerMove}
            onMouseLeave={() => setHoveredTick(null)}
          >
            {/* Grille horizontale simple */}
            {yGridValues.map((val, idx) => {
              const y = yForValue(val);
              return (
                <g key={idx}>
                  <line
                    x1={PADDING.left}
                    y1={y}
                    x2={CHART_WIDTH - PADDING.right}
                    y2={y}
                    stroke="#e5e9e2"
                    strokeWidth={1}
                  />
                  <text
                    x={PADDING.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fill="#666666"
                  >
                    {formatDecimalFr(val, decimals)}
                  </text>
                </g>
              );
            })}

            {/* Axes */}
            <line
              x1={PADDING.left}
              y1={PADDING.top}
              x2={PADDING.left}
              y2={PADDING.top + plotHeight}
              stroke="#bcc5b8"
              strokeWidth={1}
            />
            <line
              x1={PADDING.left}
              y1={PADDING.top + plotHeight}
              x2={CHART_WIDTH - PADDING.right}
              y2={PADDING.top + plotHeight}
              stroke="#bcc5b8"
              strokeWidth={1}
            />

            {/* Étiquettes de ticks réels sur l'axe X */}
            {xAxisTicks.map((tick) => {
              const x = xForTick(tick);
              return (
                <g key={tick}>
                  <line
                    x1={x}
                    y1={PADDING.top + plotHeight}
                    x2={x}
                    y2={PADDING.top + plotHeight + 4}
                    stroke="#bcc5b8"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={PADDING.top + plotHeight + 17}
                    textAnchor="middle"
                    fontSize={10}
                    fill="#666666"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Séries en lignes droites (segments interrompus sur valeur nulle) */}
            {series.map((s) => {
              const segments: Array<Array<{ x: number; y: number }>> = [];
              let current: Array<{ x: number; y: number }> = [];

              for (const pt of s.points) {
                if (pt.value === null || !Number.isFinite(pt.value)) {
                  if (current.length > 0) {
                    segments.push(current);
                    current = [];
                  }
                } else {
                  current.push({
                    x: xForTick(pt.tick),
                    y: yForValue(pt.value),
                  });
                }
              }
              if (current.length > 0) {
                segments.push(current);
              }

              return (
                <g key={s.id}>
                  {segments.map((seg, segIdx) =>
                    seg.length === 1 ? (
                      <circle
                        key={segIdx}
                        cx={seg[0].x}
                        cy={seg[0].y}
                        r={2.5}
                        fill={s.color}
                      />
                    ) : (
                      <polyline
                        key={segIdx}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={1.8}
                        strokeLinejoin="miter"
                        points={seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                      />
                    ),
                  )}
                </g>
              );
            })}

            {/* Repère vertical de survol */}
            {hoveredTick !== null && hoveredIndex >= 0 && (
              <g>
                <line
                  x1={xForTick(hoveredTick)}
                  y1={PADDING.top}
                  x2={xForTick(hoveredTick)}
                  y2={PADDING.top + plotHeight}
                  stroke="#5b665d"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {series.map((s) => {
                  const val = s.points[hoveredIndex]?.value ?? null;
                  if (val === null || !Number.isFinite(val)) {
                    return null;
                  }
                  return (
                    <circle
                      key={s.id}
                      cx={xForTick(hoveredTick)}
                      cy={yForValue(val)}
                      r={3.2}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={1}
                    />
                  );
                })}
              </g>
            )}
          </svg>

          <div className="chart-footer">
            <div className="chart-legend">
              {series.map((s) => (
                <span key={s.id} className="chart-legend-item">
                  <i
                    className="status-dot"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  {s.label}
                </span>
              ))}
            </div>
            <span className="chart-axis-note">Axe X : tick (min)</span>
          </div>

          {hoveredTick !== null && hoveredIndex >= 0 && (
            <div className="chart-tooltip" role="status">
              <strong>Tick {hoveredTick}</strong>
              <div className="chart-tooltip-values">
                {series.map((s) => (
                  <span key={s.id}>
                    <i
                      className="status-dot"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    {s.label} : <b>{formatVal(s.points[hoveredIndex]?.value ?? null)}</b>
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </figure>
  );
}
