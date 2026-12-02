import { useMemo, useState } from 'react';
import { ArrowDownUp, ArrowRight } from 'lucide-react';
import {
  CleaningRecord,
  REGIONS,
  RegionName,
  StoreInfo,
  ZONE_DEFINITIONS,
} from '../types/cleaning';
import {
  computeDailyTrends,
  computeStoreMetrics,
  filterRecordsByDays,
  formatShortDateTime,
  StoreMetrics,
} from '../utils/analytics';
import { TrendChart } from './TrendChart';

interface OverviewViewProps {
  stores: StoreInfo[];
  records: CleaningRecord[];
  threshold: number;
  lastSyncAt: string;
  onInspectStore: (storeId: string) => void;
  onCompareWithStore: (storeId: string) => void;
}

type SortField = 'avgScore' | 'complianceRate' | 'onTimeRate' | 'openIssues';

export function OverviewView({
  stores,
  records,
  threshold,
  lastSyncAt,
  onInspectStore,
  onCompareWithStore,
}: OverviewViewProps) {
  const [periodDays, setPeriodDays] = useState<7 | 14>(14);
  const [regionFilter, setRegionFilter] = useState<'all' | RegionName>('all');
  const [sortBy, setSortBy] = useState<SortField>('avgScore');
  const [sortAsc, setSortAsc] = useState(false);

  const scopedStores = useMemo(
    () =>
      regionFilter === 'all'
        ? stores
        : stores.filter((s) => s.region === regionFilter),
    [stores, regionFilter]
  );

  const scopedRecords = useMemo(() => {
    const timeFiltered = filterRecordsByDays(records, periodDays);
    const ids = new Set(scopedStores.map((s) => s.id));
    return timeFiltered.filter((r) => ids.has(r.storeId));
  }, [records, periodDays, scopedStores]);

  const storeMetrics = useMemo(
    () => computeStoreMetrics(scopedStores, scopedRecords, threshold),
    [scopedStores, scopedRecords, threshold]
  );

  const sortedMetrics = useMemo(() => {
    const list = [...storeMetrics];
    list.sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortAsc ? diff : -diff;
    });
    return list;
  }, [storeMetrics, sortBy, sortAsc]);

  // Pick 3 representative stores for the overview trend chart (highest, median, lowest)
  const [chartStoreIds, setChartStoreIds] = useState<string[]>([
    'st-sh01',
    'st-bj01',
    'st-sz01',
  ]);

  const effectiveChartIds = useMemo(() => {
    const valid = chartStoreIds.filter((id) =>
      scopedStores.some((s) => s.id === id)
    );
    if (valid.length > 0) return valid;
    return scopedStores.slice(0, 3).map((s) => s.id);
  }, [chartStoreIds, scopedStores]);

  const dailyTrends = useMemo(
    () => computeDailyTrends(scopedStores, scopedRecords, periodDays),
    [scopedStores, scopedRecords, periodDays]
  );

  const overallSummary = useMemo(() => {
    const total = scopedRecords.length;
    const avgScore =
      total > 0
        ? Number(
            (scopedRecords.reduce((s, r) => s + r.score, 0) / total).toFixed(1)
          )
        : 0;
    const compliant = scopedRecords.filter(
      (r) => r.score >= threshold && r.status !== 'non_compliant'
    ).length;
    const complianceRate =
      total > 0 ? Number(((compliant / total) * 100).toFixed(1)) : 0;
    const onTime = scopedRecords.filter((r) => r.onTime).length;
    const onTimeRate =
      total > 0 ? Number(((onTime / total) * 100).toFixed(1)) : 0;
    const openIssues = scopedRecords.filter(
      (r) =>
        r.remediationStatus === 'pending' ||
        (!r.reviewed && r.status !== 'compliant')
    ).length;
    const connectedStores = scopedStores.filter(
      (s) => s.terminalStatus === 'connected'
    ).length;

    return {
      total,
      avgScore,
      complianceRate,
      onTimeRate,
      openIssues,
      connectedStores,
    };
  }, [scopedRecords, scopedStores, threshold]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(field);
      setSortAsc(field === 'openIssues' ? false : false);
    }
  };

  const toggleChartStore = (storeId: string) => {
    setChartStoreIds((prev) => {
      if (prev.includes(storeId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== storeId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), storeId];
      }
      return [...prev, storeId];
    });
  };

  const scoreColorClass = (score: number) => {
    if (score >= 95) return 'text-emerald-700 font-semibold';
    if (score >= threshold) return 'text-slate-800 font-medium';
    if (score >= 82) return 'text-amber-700 font-semibold';
    return 'text-red-700 font-semibold';
  };

  const gradeTextClass = (grade: StoreMetrics['grade']) => {
    if (grade === '优秀') return 'text-emerald-700';
    if (grade === '达标') return 'text-teal-700';
    return 'text-red-700 font-semibold';
  };

  return (
    <div className="space-y-6">
      {/* Workspace Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            门店清洁合规总览
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            覆盖 {scopedStores.length} 家门店 · 近 {periodDays} 天共采集{' '}
            <span className="font-mono tabular-nums text-slate-700">
              {overallSummary.total}
            </span>{' '}
            条清洁记录 · 基准达标线 {threshold} 分
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Region Segmented Filter */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setRegionFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                regionFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              全部区域
            </button>
            {REGIONS.map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  regionFilter === region
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {region}
              </button>
            ))}
          </div>

          {/* Period Segmented Filter */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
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

      {/* Flat 4-Column KPI Strip (Single Elevation, Hairline Dividers) */}
      <section
        aria-label="核心合规指标"
        className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">全网综合合规率</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {overallSummary.complianceRate.toFixed(1)}%
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              均分 {overallSummary.avgScore.toFixed(1)}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            目标要求 ≥ {threshold} 分 · 达标即通过
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">清洁班次按时率</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {overallSummary.onTimeRate.toFixed(1)}%
            </span>
            <span
              className={`text-xs font-medium ${
                overallSummary.onTimeRate >= 90
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {overallSummary.onTimeRate >= 90 ? '按时达标' : '存在延迟'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            早班开档 / 午市交接 / 晚间收档
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">待整改与未复核项</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                overallSummary.openIssues > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {overallSummary.openIssues}
            </span>
            <span className="text-xs text-slate-500">项异常待闭环</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            含关键控制点扣分及低于 {threshold} 分项
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">门店终端同步在线</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {overallSummary.connectedStores}/{scopedStores.length}
            </span>
            <span className="text-xs text-teal-700">自动采集运行中</span>
          </div>
          <div className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
            最近同步 {formatShortDateTime(lastSyncAt)}
          </div>
        </div>
      </section>

      {/* Primary Focal Anchor: Multi-Store Trend Chart */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 lg:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              门店合规得分趋势比对
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              点击下方门店名称切换对比曲线（最多同时叠加 4 家门店）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {scopedStores.map((st) => {
              const active = effectiveChartIds.includes(st.id);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => toggleChartStore(st.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {st.name.replace(/上海|北京|深圳|广州|杭州/, '')}
                </button>
              );
            })}
          </div>
        </div>

        <TrendChart
          points={dailyTrends}
          stores={scopedStores}
          selectedStoreIds={effectiveChartIds}
          threshold={threshold}
        />
      </section>

      {/* High-Density Store Compliance Ranking & Zone Matrix Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              各门店合规排行与分区得分矩阵
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              点击列标题排序；点击门店名称查看明细记录，或一键进入多店比对
            </p>
          </div>
          <div className="text-xs text-slate-500">
            颜色说明：
            <span className="ml-1 text-emerald-700 font-medium">≥95 优秀</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-slate-700">{threshold}–94 达标</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-amber-700 font-medium">82–{threshold - 1} 预警</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-red-700 font-medium">&lt;82 需整改</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">门店信息</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('avgScore')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>综合均分</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('complianceRate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>合规率</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('onTimeRate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>按时率</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                {ZONE_DEFINITIONS.map((z) => (
                  <th
                    key={z.id}
                    className="px-2.5 py-3 text-right whitespace-nowrap"
                  >
                    {z.shortName}
                  </th>
                ))}
                <th className="px-3 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('openIssues')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>待闭环</span>
                    <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 whitespace-nowrap">评估等级</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedMetrics.map((m, idx) => (
                <tr
                  key={m.store.id}
                  className="transition-colors hover:bg-slate-50/90"
                >
                  <td className="py-3 pl-5 pr-3">
                    <button
                      type="button"
                      onClick={() => onInspectStore(m.store.id)}
                      className="text-left group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-medium text-slate-900 group-hover:text-teal-700 transition-colors">
                          {m.store.name}
                        </span>
                      </div>
                      <div className="mt-0.5 pl-6 text-xs text-slate-500">
                        <span className="font-mono">{m.store.code}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>{m.store.region}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>店长 {m.store.manager}</span>
                      </div>
                    </button>
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono tabular-nums ${scoreColorClass(
                      m.avgScore
                    )}`}
                  >
                    {m.avgScore.toFixed(1)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {m.complianceRate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {m.onTimeRate.toFixed(1)}%
                  </td>
                  {ZONE_DEFINITIONS.map((z) => {
                    const zScore = m.zoneScores[z.id];
                    return (
                      <td
                        key={z.id}
                        className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${scoreColorClass(
                          zScore
                        )}`}
                      >
                        {zScore > 0 ? zScore.toFixed(1) : '--'}
                      </td>
                    );
                  })}
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    <span
                      className={
                        m.openIssues > 0
                          ? 'font-semibold text-red-700'
                          : 'text-slate-400'
                      }
                    >
                      {m.openIssues}
                    </span>
                  </td>
                  <td className={`px-3 py-3 text-xs whitespace-nowrap ${gradeTextClass(m.grade)}`}>
                    {m.grade}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onCompareWithStore(m.store.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
                    >
                      <span>去比对</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
