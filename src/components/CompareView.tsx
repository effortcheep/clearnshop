import { useMemo, useState } from 'react';
import {
  CleaningRecord,
  StoreInfo,
  ZONE_DEFINITIONS,
  ZoneId,
} from '../types/cleaning';
import {
  computeStoreMetrics,
  filterRecordsByDays,
} from '../utils/analytics';
import { ZoneComparisonChart } from './ZoneComparisonChart';

interface CompareViewProps {
  stores: StoreInfo[];
  records: CleaningRecord[];
  threshold: number;
  selectedStoreIds: string[];
  onChangeSelectedStoreIds: (ids: string[]) => void;
  onInspectStore: (storeId: string) => void;
}

export function CompareView({
  stores,
  records,
  threshold,
  selectedStoreIds,
  onChangeSelectedStoreIds,
  onInspectStore,
}: CompareViewProps) {
  const [periodDays, setPeriodDays] = useState<7 | 14>(14);

  const scopedRecords = useMemo(
    () => filterRecordsByDays(records, periodDays),
    [records, periodDays]
  );

  const allMetrics = useMemo(
    () => computeStoreMetrics(stores, scopedRecords, threshold),
    [stores, scopedRecords, threshold]
  );

  const selectedMetrics = useMemo(
    () =>
      selectedStoreIds
        .map((id) => allMetrics.find((m) => m.store.id === id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    [selectedStoreIds, allMetrics]
  );

  const networkZoneAvg = useMemo(() => {
    const result = {} as Record<ZoneId, number>;
    for (const z of ZONE_DEFINITIONS) {
      const valid = allMetrics.filter((m) => m.zoneCounts[z.id] > 0);
      result[z.id] =
        valid.length > 0
          ? Number(
              (
                valid.reduce((sum, m) => sum + m.zoneScores[z.id], 0) /
                valid.length
              ).toFixed(1)
            )
          : 0;
    }
    return result;
  }, [allMetrics]);

  const networkAvgScore = useMemo(() => {
    if (allMetrics.length === 0) return 0;
    return Number(
      (
        allMetrics.reduce((s, m) => s + m.avgScore, 0) / allMetrics.length
      ).toFixed(1)
    );
  }, [allMetrics]);

  // Deterministic quantitative gap analysis across selected stores
  const varianceInsights = useMemo(() => {
    if (selectedMetrics.length < 2) return [];
    const sorted = [...selectedMetrics].sort((a, b) => b.avgScore - a.avgScore);
    const leader = sorted[0];
    const laggard = sorted[sorted.length - 1];
    const overallGap = Number((leader.avgScore - laggard.avgScore).toFixed(1));

    // Widest zone gap
    let maxZoneGap = 0;
    let maxZoneName = '';
    let zoneBestName = '';
    let zoneWorstName = '';

    for (const z of ZONE_DEFINITIONS) {
      const zSorted = [...selectedMetrics].sort(
        (a, b) => b.zoneScores[z.id] - a.zoneScores[z.id]
      );
      const gap = Number(
        (
          zSorted[0].zoneScores[z.id] -
          zSorted[zSorted.length - 1].zoneScores[z.id]
        ).toFixed(1)
      );
      if (gap > maxZoneGap) {
        maxZoneGap = gap;
        maxZoneName = z.name;
        zoneBestName = zSorted[0].store.name;
        zoneWorstName = zSorted[zSorted.length - 1].store.name;
      }
    }

    const belowThreshold = selectedMetrics.filter(
      (m) => m.avgScore < threshold
    );

    return [
      {
        title: '综合合规分差',
        detail: `${leader.store.name}（${leader.avgScore.toFixed(1)}分）领先 ${laggard.store.name}（${laggard.avgScore.toFixed(1)}分）共 ${overallGap} 分。`,
      },
      {
        title: '最大分区短板',
        detail: `「${maxZoneName}」分区差异最显著，${zoneBestName} 领先 ${zoneWorstName} 达 ${maxZoneGap} 分，建议优先开展跨店 SOP 复盘。`,
      },
      {
        title: '达标预警评估',
        detail:
          belowThreshold.length > 0
            ? `当前对比组中有 ${belowThreshold.length} 家门店（${belowThreshold.map((m) => m.store.name).join('、')}）低于 ${threshold} 分基准线，需重点跟进整改闭环。`
            : `当前所选 ${selectedMetrics.length} 家门店均高于 ${threshold} 分基准线，整体执行稳健。`,
      },
    ];
  }, [selectedMetrics, threshold]);

  const toggleStore = (storeId: string) => {
    if (selectedStoreIds.includes(storeId)) {
      if (selectedStoreIds.length <= 2) return; // keep at least 2 stores for comparison
      onChangeSelectedStoreIds(selectedStoreIds.filter((id) => id !== storeId));
    } else if (selectedStoreIds.length < 4) {
      onChangeSelectedStoreIds([...selectedStoreIds, storeId]);
    } else {
      onChangeSelectedStoreIds([...selectedStoreIds.slice(1), storeId]);
    }
  };

  const applyPreset = (preset: 'top_vs_bottom' | 'huadong' | 'huanan') => {
    if (preset === 'top_vs_bottom') {
      const sorted = [...allMetrics].sort((a, b) => b.avgScore - a.avgScore);
      const picks = [
        sorted[0]?.store.id,
        sorted[1]?.store.id,
        sorted[sorted.length - 2]?.store.id,
        sorted[sorted.length - 1]?.store.id,
      ].filter((id): id is string => Boolean(id));
      onChangeSelectedStoreIds(Array.from(new Set(picks)));
    } else if (preset === 'huadong') {
      onChangeSelectedStoreIds(
        stores.filter((s) => s.region === '华东区').map((s) => s.id)
      );
    } else {
      onChangeSelectedStoreIds(
        stores.filter((s) => s.region === '华南区').map((s) => s.id)
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            多门店清洁合规横向比对
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            选择 2–4 家门店进行分区达标率、作业效率与扣分项并排比对，快速定位执行落差
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyPreset('top_vs_bottom')}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            标杆 vs 末位对比
          </button>
          <button
            type="button"
            onClick={() => applyPreset('huadong')}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            华东区门店
          </button>
          <button
            type="button"
            onClick={() => applyPreset('huanan')}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            华南区门店
          </button>

          <div className="ml-1 flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {([7, 14] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setPeriodDays(days)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  periodDays === days
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                近 {days} 天
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Store Selector Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>
            已选比对门店（{selectedStoreIds.length}/4，至少保留 2 家）
          </span>
          <span className="font-mono tabular-nums">
            全网综合均分 {networkAvgScore.toFixed(1)} 分
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {stores.map((st) => {
            const active = selectedStoreIds.includes(st.id);
            const metric = allMetrics.find((m) => m.store.id === st.id);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => toggleStore(st.id)}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <span>{st.name}</span>
                <span
                  className={`font-mono tabular-nums ${
                    active ? 'text-teal-100' : 'text-slate-500'
                  }`}
                >
                  {metric ? metric.avgScore.toFixed(1) : '--'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Automated Quantitative Gap Summary */}
      {varianceInsights.length > 0 && (
        <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white md:grid-cols-3 md:divide-y-0 md:divide-x">
          {varianceInsights.map((item) => (
            <div key={item.title} className="p-4 lg:p-5">
              <div className="text-xs font-semibold text-teal-800">
                {item.title}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                {item.detail}
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Grouped Bar Chart across 5 Zones */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 lg:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              五大清洁分区得分横向柱状对比
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              并排展示所选门店与全网分区均值的得分差距（近 {periodDays} 天有效记录均值）
            </p>
          </div>
        </div>

        <ZoneComparisonChart
          selectedMetrics={selectedMetrics}
          networkZoneAvg={networkZoneAvg}
          threshold={threshold}
        />
      </section>

      {/* Side-by-Side Structured Comparison Matrix */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            关键合规指标并排明细表
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="w-44 py-3 pl-5 pr-3 whitespace-nowrap">比对维度</th>
                {selectedMetrics.map((m) => (
                  <th key={m.store.id} className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onInspectStore(m.store.id)}
                      className="text-left hover:text-teal-700"
                    >
                      <div className="font-semibold text-slate-900">
                        {m.store.name}
                      </div>
                      <div className="font-normal text-slate-400">
                        {m.store.region} · {m.store.manager}
                      </div>
                    </button>
                  </th>
                ))}
                <th className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                  全网均值
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  综合合规得分
                </td>
                {selectedMetrics.map((m) => {
                  const delta = Number((m.avgScore - networkAvgScore).toFixed(1));
                  return (
                    <td key={m.store.id} className="px-4 py-3 font-mono tabular-nums">
                      <span
                        className={
                          m.avgScore >= 95
                            ? 'font-semibold text-emerald-700'
                            : m.avgScore >= threshold
                              ? 'font-semibold text-slate-900'
                              : 'font-semibold text-red-700'
                        }
                      >
                        {m.avgScore.toFixed(1)} 分
                      </span>
                      <span
                        className={`ml-2 text-xs ${
                          delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {delta >= 0 ? `+${delta}` : delta}
                      </span>
                    </td>
                  );
                })}
                <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                  {networkAvgScore.toFixed(1)} 分
                </td>
              </tr>

              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  合规达标率
                </td>
                {selectedMetrics.map((m) => (
                  <td
                    key={m.store.id}
                    className="px-4 py-3 font-mono text-slate-800 tabular-nums"
                  >
                    {m.complianceRate.toFixed(1)}%
                  </td>
                ))}
                <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                  {(
                    allMetrics.reduce((s, m) => s + m.complianceRate, 0) /
                    Math.max(1, allMetrics.length)
                  ).toFixed(1)}
                  %
                </td>
              </tr>

              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  班次按时完工率
                </td>
                {selectedMetrics.map((m) => (
                  <td
                    key={m.store.id}
                    className="px-4 py-3 font-mono text-slate-800 tabular-nums"
                  >
                    {m.onTimeRate.toFixed(1)}%
                  </td>
                ))}
                <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                  {(
                    allMetrics.reduce((s, m) => s + m.onTimeRate, 0) /
                    Math.max(1, allMetrics.length)
                  ).toFixed(1)}
                  %
                </td>
              </tr>

              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  平均单次清洁耗时
                </td>
                {selectedMetrics.map((m) => (
                  <td
                    key={m.store.id}
                    className="px-4 py-3 font-mono text-slate-800 tabular-nums"
                  >
                    {m.avgDuration.toFixed(1)} 分钟
                  </td>
                ))}
                <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                  {(
                    allMetrics.reduce((s, m) => s + m.avgDuration, 0) /
                    Math.max(1, allMetrics.length)
                  ).toFixed(1)}{' '}
                  分钟
                </td>
              </tr>

              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  待整改 / 未复核数
                </td>
                {selectedMetrics.map((m) => (
                  <td
                    key={m.store.id}
                    className={`px-4 py-3 font-mono tabular-nums ${
                      m.openIssues > 0
                        ? 'font-semibold text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {m.openIssues} 项
                  </td>
                ))}
                <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                  {(
                    allMetrics.reduce((s, m) => s + m.openIssues, 0) /
                    Math.max(1, allMetrics.length)
                  ).toFixed(1)}{' '}
                  项
                </td>
              </tr>

              {ZONE_DEFINITIONS.map((zone) => (
                <tr key={zone.id}>
                  <td className="py-3 pl-5 pr-3 text-slate-600">
                    分区 · {zone.name}
                  </td>
                  {selectedMetrics.map((m) => {
                    const sc = m.zoneScores[zone.id];
                    const diff = Number((sc - networkZoneAvg[zone.id]).toFixed(1));
                    return (
                      <td
                        key={m.store.id}
                        className="px-4 py-3 font-mono tabular-nums"
                      >
                        <span
                          className={
                            sc >= threshold
                              ? 'text-slate-900'
                              : 'font-semibold text-red-700'
                          }
                        >
                          {sc.toFixed(1)}
                        </span>
                        <span
                          className={`ml-2 text-xs ${
                            diff >= 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {diff >= 0 ? `+${diff}` : diff}
                        </span>
                      </td>
                    );
                  })}
                  <td className="py-3 pl-4 pr-5 text-right font-mono text-slate-500 tabular-nums">
                    {networkZoneAvg[zone.id].toFixed(1)}
                  </td>
                </tr>
              ))}

              <tr>
                <td className="py-3 pl-5 pr-3 font-medium text-slate-600">
                  最高频扣分项
                </td>
                {selectedMetrics.map((m) => (
                  <td
                    key={m.store.id}
                    className="px-4 py-3 text-xs leading-relaxed text-slate-700"
                  >
                    {m.topFailureItem}
                  </td>
                ))}
                <td className="py-3 pl-4 pr-5 text-right text-xs text-slate-400">
                  --
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
