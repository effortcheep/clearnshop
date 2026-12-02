import { useMemo, useState } from 'react';
import { DailyTrendPoint } from '../utils/analytics';
import { StoreInfo } from '../types/cleaning';

interface TrendChartProps {
  points: DailyTrendPoint[];
  stores: StoreInfo[];
  selectedStoreIds: string[];
  threshold: number;
}

const SERIES_COLORS = ['#0F766E', '#2563EB', '#D97706', '#DC2626'];

export function TrendChart({
  points,
  stores,
  selectedStoreIds,
  threshold,
}: TrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 880;
  const height = 276;
  const padLeft = 44;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const yMin = 65;
  const yMax = 100;
  const yTicks = [100, 95, 90, 80, 70];

  const getX = (idx: number) => {
    if (points.length <= 1) return padLeft + innerW / 2;
    return padLeft + (idx / (points.length - 1)) * innerW;
  };

  const getY = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return padTop + ((yMax - clamped) / (yMax - yMin)) * innerH;
  };

  const buildPath = (values: (number | null)[]) => {
    let d = '';
    values.forEach((v, idx) => {
      if (v === null || v === 0) return;
      const x = getX(idx);
      const y = getY(v);
      d += d === '' ? `M ${x} ${y}` : ` L ${x} ${y}`;
    });
    return d;
  };

  const overallPath = useMemo(
    () => buildPath(points.map((p) => (p.overallScore > 0 ? p.overallScore : null))),
    [points]
  );

  const storeSeries = useMemo(() => {
    return selectedStoreIds
      .map((id, index) => {
        const store = stores.find((s) => s.id === id);
        if (!store) return null;
        const values = points.map((p) => p.storeScores[id] ?? null);
        return {
          store,
          color: SERIES_COLORS[index % SERIES_COLORS.length],
          values,
          path: buildPath(values),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [points, stores, selectedStoreIds]);

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const thresholdY = getY(threshold);

  return (
    <div className="relative w-full">
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[620px] h-auto select-none"
          role="img"
          aria-label="各门店清洁合规得分趋势对比图"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal Gridlines */}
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

          {/* Compliance Threshold Line */}
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={thresholdY}
            y2={thresholdY}
            stroke="#0F766E"
            strokeWidth={1.25}
            strokeDasharray="4 4"
            opacity={0.7}
          />
          <text
            x={width - padRight - 4}
            y={thresholdY - 6}
            textAnchor="end"
            className="fill-teal-700 text-[11px] font-medium"
          >
            合规基准线 {threshold}分
          </text>

          {/* Network Average Dashed Baseline */}
          {overallPath && (
            <path
              d={overallPath}
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.75}
              strokeDasharray="3 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Individual Store Lines */}
          {storeSeries.map((series) => (
            <g key={series.store.id}>
              {series.path && (
                <path
                  d={series.path}
                  fill="none"
                  stroke={series.color}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {series.values.map((val, idx) => {
                if (val === null) return null;
                const isHovered = hoverIdx === idx;
                return (
                  <circle
                    key={`${series.store.id}-${idx}`}
                    cx={getX(idx)}
                    cy={getY(val)}
                    r={isHovered ? 4.5 : 2.75}
                    fill="#FFFFFF"
                    stroke={series.color}
                    strokeWidth={2}
                  />
                );
              })}
            </g>
          ))}

          {/* X-axis Labels */}
          {points.map((pt, idx) => {
            const showLabel =
              points.length <= 10 || idx % 2 === 0 || idx === points.length - 1;
            if (!showLabel) return null;
            return (
              <text
                key={pt.dateKey}
                x={getX(idx)}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 text-[11px] font-mono tabular-nums"
              >
                {pt.label}
              </text>
            );
          })}

          {/* Hover Vertical Crosshair */}
          {hoverIdx !== null && (
            <line
              x1={getX(hoverIdx)}
              x2={getX(hoverIdx)}
              y1={padTop}
              y2={height - padBottom}
              stroke="#CBD5E1"
              strokeWidth={1}
            />
          )}

          {/* Interactive Hit Columns */}
          {points.map((pt, idx) => {
            const colWidth = innerW / Math.max(1, points.length - 1);
            const x = getX(idx) - colWidth / 2;
            return (
              <rect
                key={`hit-${pt.dateKey}`}
                x={Math.max(padLeft, x)}
                y={padTop}
                width={colWidth}
                height={innerH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>
      </div>

      {/* Hover Tooltip */}
      {activePoint && hoverIdx !== null && (
        <div
          className="pointer-events-none absolute top-3 z-10 w-56 rounded-md border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur-xs"
          style={{
            left: hoverIdx > points.length * 0.62 ? '16px' : 'auto',
            right: hoverIdx > points.length * 0.62 ? 'auto' : '16px',
          }}
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5 text-xs">
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {activePoint.dateKey}
            </span>
            <span className="text-slate-500 tabular-nums">
              全网均值 {activePoint.overallScore.toFixed(1)}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            {storeSeries.map((s) => {
              const score = activePoint.storeScores[s.store.id];
              return (
                <div key={s.store.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate text-slate-700">
                    <span
                      className="inline-block h-2 w-2 shrink-0 rounded-xs"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{s.store.name}</span>
                  </span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {score !== null && score !== undefined ? `${score.toFixed(1)}分` : '--'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Legend Bar */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <span className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
          <span>全网均值</span>
        </span>
        {storeSeries.map((s) => (
          <span key={s.store.id} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.store.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
