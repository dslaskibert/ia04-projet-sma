import { useState } from 'react';
import type { BarDatum } from '../../utils/resultsData';
import { formatDecimalFr, UNAVAILABLE_LABEL } from '../../utils/statsFormatting';

interface SimpleBarChartProps {
  title: string;
  unit: string;
  data: readonly BarDatum[];
  color?: string;
  yMax?: number;
  decimals?: number;
  height?: number;
  onSelectBar?: (id: string) => void;
}

const CHART_WIDTH = 520;
const PADDING = { top: 20, right: 16, bottom: 34, left: 48 };

/**
 * Graphique en barres SVG strictement statique (barres pleines, sans animation).
 */
export function SimpleBarChart({
  title,
  unit,
  data,
  color = '#32684b',
  yMax,
  decimals = 1,
  height = 195,
  onSelectBar,
}: SimpleBarChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const validValues = data
    .map((d) => d.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const hasData = data.length > 0 && validValues.length > 0;
  const maxVal = hasData ? Math.max(...validValues) : 0;
  const domainMax =
    yMax !== undefined ? yMax : maxVal <= 0 ? 1 : maxVal * 1.12;

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = height - PADDING.top - PADDING.bottom;

  const yGridValues = [
    0,
    domainMax * 0.25,
    domainMax * 0.5,
    domainMax * 0.75,
    domainMax,
  ];

  const yForValue = (value: number): number => {
    const clamped = Math.max(0, Math.min(domainMax, value));
    return PADDING.top + plotHeight - (clamped / domainMax) * plotHeight;
  };

  const slotWidth = data.length > 0 ? plotWidth / data.length : plotWidth;
  const barWidth = Math.min(44, Math.max(12, slotWidth * 0.56));

  const hoveredItem = hoveredId
    ? (data.find((d) => d.id === hoveredId) ?? null)
    : null;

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
            onMouseLeave={() => setHoveredId(null)}
          >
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

            {data.map((datum, idx) => {
              const centerX = PADDING.left + slotWidth * (idx + 0.5);
              const barX = centerX - barWidth / 2;
              const isValid =
                datum.value !== null && Number.isFinite(datum.value);
              const barTop = isValid
                ? yForValue(datum.value as number)
                : PADDING.top + plotHeight;
              const barHeight = Math.max(0, PADDING.top + plotHeight - barTop);
              const isHovered = hoveredId === datum.id;

              return (
                <g
                  key={datum.id}
                  style={onSelectBar ? { cursor: 'pointer' } : undefined}
                  onMouseEnter={() => setHoveredId(datum.id)}
                  onClick={() => onSelectBar?.(datum.id)}
                >
                  {isValid && (
                    <>
                      <rect
                        x={barX}
                        y={barTop}
                        width={barWidth}
                        height={barHeight}
                        fill={color}
                        stroke={isHovered ? '#24382c' : 'none'}
                        strokeWidth={isHovered ? 1.5 : 0}
                      />
                      <text
                        x={centerX}
                        y={Math.max(PADDING.top - 4, barTop - 5)}
                        textAnchor="middle"
                        fontSize={10}
                        fill="#222222"
                      >
                        {formatDecimalFr(datum.value, decimals)}
                      </text>
                    </>
                  )}
                  <text
                    x={centerX}
                    y={PADDING.top + plotHeight + 17}
                    textAnchor="middle"
                    fontSize={10}
                    fill="#555555"
                  >
                    {datum.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoveredItem && (
            <div className="chart-tooltip" role="status">
              <strong>{hoveredItem.label}</strong>
              <div className="chart-tooltip-values">
                <span>
                  {title} : <b>{formatVal(hoveredItem.value)}</b>
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </figure>
  );
}
