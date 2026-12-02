import { useState } from 'react';
import { ZONE_DEFINITIONS, ZoneId } from '../types/cleaning';
import { StoreMetrics } from '../utils/analytics';

interface ZoneComparisonChartProps {
  selectedMetrics: StoreMetrics[];
  networkZoneAvg: Record<ZoneId, number>;
  threshold: number;
}

const BAR_COLORS = ['#0F766E', '#2563EB', '#D97706', '#DC2626'];

export function ZoneComparisonChart({
  selectedMetrics,
  networkZoneAvg,
  threshold,
}: ZoneComparisonChartProps) {
  const [hoveredZone, setHoveredZone] = useState<ZoneId | null>(null);

  const width = 880;
  const height = 290;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 42;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const yMin = 50;
  const yMax = 100;
  const yTicks = [100, 90, 80, 70, 60];

  const getY = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return padTop + ((yMax - clamped) / (yMax - yMin)) * innerH;
  };

  const groupWidth = innerW / ZONE_DEFINITIONS.length;
  const seriesCount = selectedMetrics.length + 1; // +1 for network benchmark bar
  const barGap = 5;
  const maxBarWidth = 28;
  const totalBarsSpace = groupWidth - 34;
  const barWidth = Math.min(
    maxBarWidth,
    Math.max(12, (totalBarsSpace - barGap * (seriesCount - 1)) / seriesCount)
  );
  const actualGroupBarsWidth =
    barWidth * seriesCount + barGap * (seriesCount - 1);

  const thresholdY = getY(threshold);

  return (
    <div className="relative w-full">
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[640px] h-auto select-none"
          role="img"
          aria-label="各清洁分区门店合规得分分组柱状比对图"
          onMouseLeave={() => setHoveredZone(null)}
        >
          {/* Y-axis Gridlines */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Groups */}
          {ZONE_DEFINITIONS.map((zone, gIdx) => {
            const groupStartX = padLeft + gIdx * groupWidth;
            const barsOriginX =
              groupStartX + (groupWidth - actualGroupBarsWidth) / 2;
            const isHovered = hoveredZone === zone.id;

            return (
              <g
                key={zone.id}
                onMouseEnter={() => setHoveredZone(zone.id)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect
                    x={groupStartX + 4}
                    y={padTop - 6}
                    width={groupWidth - 8}
                    height={innerH + 10}
                    rx={6}
                    fill="#F8FAFC"
                  />
                )}

                {/* Selected Store Bars */}
                {selectedMetrics.map((m, sIdx) => {
                  const score = m.zoneScores[zone.id] ?? 0;
                  const x = barsOriginX + sIdx * (barWidth + barGap);
                  const y = getY(score);
                  const barH = Math.max(2, padTop + innerH - y);
                  const color = BAR_COLORS[sIdx % BAR_COLORS.length];

                  return (
                    <g key={m.store.id}>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx={3}
                        fill={color}
                        opacity={hoveredZone && !isHovered ? 0.55 : 0.92}
                      />
                      <text
                        x={x + barWidth / 2}
                        y={y - 5}
                        textAnchor="middle"
                        className="fill-slate-600 text-[10px] font-mono tabular-nums"
                      >
                        {score > 0 ? score.toFixed(0) : '-'}
                      </text>
                    </g>
                  );
                })}

                {/* Network Benchmark Bar */}
                {(() => {
                  const avgScore = networkZoneAvg[zone.id] ?? 0;
                  const x =
                    barsOriginX + selectedMetrics.length * (barWidth + barGap);
                  const y = getY(avgScore);
                  const barH = Math.max(2, padTop + innerH - y);
                  return (
                    <g>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx={3}
                        fill="#CBD5E1"
                        opacity={hoveredZone && !isHovered ? 0.5 : 0.95}
                      />
                      <text
                        x={x + barWidth / 2}
                        y={y - 5}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono tabular-nums"
                      >
                        {avgScore > 0 ? avgScore.toFixed(0) : '-'}
                      </text>
                    </g>
                  );
                })()}

                {/* Zone X-axis Label */}
                <text
                  x={groupStartX + groupWidth / 2}
                  y={height - 14}
                  textAnchor="middle"
                  className="fill-slate-700 text-[12px] font-medium"
                >
                  {zone.name}
                </text>
              </g>
            );
          })}

          {/* Compliance Threshold Line on Top */}
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={thresholdY}
            y2={thresholdY}
            stroke="#0F766E"
            strokeWidth={1.25}
            strokeDasharray="4 4"
            opacity={0.75}
          />
          <text
            x={width - padRight - 2}
            y={thresholdY - 6}
            textAnchor="end"
            className="fill-teal-700 text-[11px] font-medium"
          >
            达标线 {threshold}分
          </text>
        </svg>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
        {selectedMetrics.map((m, idx) => (
          <span key={m.store.id} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs"
              style={{ backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
            />
            <span>{m.store.name}</span>
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-300" />
          <span>全网分区均值</span>
        </span>
      </div>
    </div>
  );
}
