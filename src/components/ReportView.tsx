import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  CleaningRecord,
  REGIONS,
  RegionName,
  StoreInfo,
  ZONE_DEFINITIONS,
  ZONE_MAP,
} from '../types/cleaning';
import {
  computeRegionSummary,
  computeStoreMetrics,
  computeTopFailures,
  filterRecordsByDays,
  formatShortDateTime,
} from '../utils/analytics';

import { buildReportCsvContent } from '../utils/cleaningEngine';

interface ReportViewProps {
  stores: StoreInfo[];
  records: CleaningRecord[];
  threshold: number;
  onSelectRecord: (record: CleaningRecord) => void;
}

export function ReportView({
  stores,
  records,
  threshold,
  onSelectRecord,
}: ReportViewProps) {
  const [periodDays, setPeriodDays] = useState<7 | 14 | 30>(14);
  const [regionFilter, setRegionFilter] = useState<'all' | RegionName>('all');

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
    () =>
      computeStoreMetrics(scopedStores, scopedRecords, threshold).sort(
        (a, b) => b.avgScore - a.avgScore
      ),
    [scopedStores, scopedRecords, threshold]
  );

  const regionSummary = useMemo(
    () => computeRegionSummary(storeMetrics),
    [storeMetrics]
  );

  const topFailures = useMemo(
    () => computeTopFailures(scopedRecords, 6),
    [scopedRecords]
  );

  const pendingRemediations = useMemo(
    () =>
      scopedRecords
        .filter((r) => r.remediationStatus === 'pending' || r.status === 'non_compliant')
        .slice(0, 8),
    [scopedRecords]
  );

  const summary = useMemo(() => {
    const total = scopedRecords.length;
    const avgScore =
      total > 0
        ? Number((scopedRecords.reduce((s, r) => s + r.score, 0) / total).toFixed(1))
        : 0;
    const compliant = scopedRecords.filter(
      (r) => r.score >= threshold && r.status !== 'non_compliant'
    ).length;
    const complianceRate =
      total > 0 ? Number(((compliant / total) * 100).toFixed(1)) : 0;
    const excellentStores = storeMetrics.filter((m) => m.grade === '优秀').length;
    const qualifiedStores = storeMetrics.filter((m) => m.grade === '达标').length;
    const needActionStores = storeMetrics.filter((m) => m.grade === '需整改').length;

    return {
      total,
      avgScore,
      complianceRate,
      excellentStores,
      qualifiedStores,
      needActionStores,
    };
  }, [scopedRecords, storeMetrics, threshold]);

  const handleExportCsv = () => {
    const csv = buildReportCsvContent(stores, records, periodDays, regionFilter);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `门店清洁合规对比报表-${periodDays}天.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const generatedDateStr = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  return (
    <div className="space-y-6">
      {/* Control Toolbar (hidden in print) */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            门店清洁合规数据对比报表
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            一键生成面向运营管理层的合规评估简报，支持打印归档或导出 Excel 兼容 CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {([7, 14, 30] as const).map((days) => (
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

          <select
            aria-label="选择报表区域范围"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value as 'all' | RegionName)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">全部区域</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>打印报表</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出 CSV</span>
          </button>
        </div>
      </div>

      {/* Print-Ready Executive Report Sheet */}
      <article className="print-container rounded-lg border border-slate-200 bg-white p-6 lg:p-8 space-y-8">
        {/* Report Title Block */}
        <header className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {regionFilter === 'all' ? '全国门店' : regionFilter}清洁合规评估与数据对比报表
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              统计周期：近 {periodDays} 天 · 合规达标基准线：{threshold} 分 · 覆盖门店：
              {scopedStores.length} 家
            </p>
          </div>
          <div className="font-mono text-xs text-slate-500 tabular-nums">
            生成日期 {generatedDateStr}
          </div>
        </header>

        {/* Executive Summary Metrics */}
        <section className="grid grid-cols-2 gap-6 border-b border-slate-100 pb-6 lg:grid-cols-4">
          <div>
            <div className="text-xs text-slate-500">周期有效记录数</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.total}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">综合合规达标率</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-teal-700 tabular-nums">
              {summary.complianceRate.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">全网综合平均分</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.avgScore.toFixed(1)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">门店等级分布（优/达/改）</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
              <span className="text-emerald-700">{summary.excellentStores}</span>
              <span className="mx-1 text-slate-300">/</span>
              <span className="text-slate-800">{summary.qualifiedStores}</span>
              <span className="mx-1 text-slate-300">/</span>
              <span className="text-red-700">{summary.needActionStores}</span>
            </div>
          </div>
        </section>

        {/* Section 01: Regional Comparison */}
        {regionFilter === 'all' && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              01. 区域清洁合规对比汇总
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-y border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-3 pr-3">大区</th>
                    <th className="px-3 py-2.5 text-right">门店数</th>
                    <th className="px-3 py-2.5 text-right">综合均分</th>
                    <th className="px-3 py-2.5 text-right">合规达标率</th>
                    <th className="px-3 py-2.5 text-right">按时完成率</th>
                    <th className="py-2.5 pl-3 pr-3 text-right">待闭环异常</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regionSummary.map((r) => (
                    <tr key={r.region}>
                      <td className="py-2.5 pl-3 pr-3 font-medium text-slate-900">
                        {r.region}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {r.storeCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {r.avgScore.toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {r.complianceRate.toFixed(1)}%
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {r.onTimeRate.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 pl-3 pr-3 text-right font-mono tabular-nums ${
                          r.openIssues > 0
                            ? 'font-semibold text-red-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {r.openIssues}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Section 02: Full Store Ranking Table */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {regionFilter === 'all' ? '02.' : '01.'} 各门店综合评估与分区达标明细
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                  <th className="py-2.5 pl-3 pr-2">排名</th>
                  <th className="px-2 py-2.5">门店名称</th>
                  <th className="px-2 py-2.5 text-right">均分</th>
                  <th className="px-2 py-2.5 text-right">合规率</th>
                  <th className="px-2 py-2.5 text-right">按时率</th>
                  {ZONE_DEFINITIONS.map((z) => (
                    <th key={z.id} className="px-2 py-2.5 text-right">
                      {z.shortName}
                    </th>
                  ))}
                  <th className="py-2.5 pl-2 pr-3 text-right">评估结论</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {storeMetrics.map((m, idx) => (
                  <tr key={m.store.id}>
                    <td className="py-2.5 pl-3 pr-2 font-mono text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-2 py-2.5 font-medium text-slate-900">
                      {m.store.name}
                      <span className="ml-1.5 font-normal text-slate-400">
                        {m.store.manager}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {m.avgScore.toFixed(1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {m.complianceRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {m.onTimeRate.toFixed(1)}%
                    </td>
                    {ZONE_DEFINITIONS.map((z) => (
                      <td
                        key={z.id}
                        className={`px-2 py-2.5 text-right font-mono tabular-nums ${
                          m.zoneScores[z.id] < threshold
                            ? 'font-semibold text-red-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {m.zoneScores[z.id].toFixed(1)}
                      </td>
                    ))}
                    <td
                      className={`py-2.5 pl-2 pr-3 text-right font-medium ${
                        m.grade === '优秀'
                          ? 'text-emerald-700'
                          : m.grade === '达标'
                            ? 'text-teal-700'
                            : 'text-red-700 font-semibold'
                      }`}
                    >
                      {m.grade}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 03: High-Frequency Non-Compliance Items & Pending Actions */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {regionFilter === 'all' ? '03.' : '02.'} 高频不合规 SOP 扣分项 Top 6
            </h3>
            {topFailures.length === 0 ? (
              <p className="text-xs text-slate-500">当前周期内无扣分项记录。</p>
            ) : (
              <div className="divide-y divide-slate-100 border-y border-slate-200">
                {topFailures.map((item, idx) => (
                  <div
                    key={`${item.zoneId}-${item.label}`}
                    className="flex items-start justify-between gap-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-mono text-slate-400 mr-2 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="font-medium text-slate-800">
                        {item.label}
                      </span>
                      <span className="ml-2 text-slate-400">
                        {item.zoneName} · 涉及 {item.affectedStores} 店
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-red-700 tabular-nums shrink-0">
                      {item.count} 次
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {regionFilter === 'all' ? '04.' : '03.'} 重点整改追踪清单
            </h3>
            {pendingRemediations.length === 0 ? (
              <p className="text-xs text-emerald-700">
                当前周期所有异常项均已复核闭环。
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-y border-slate-200">
                {pendingRemediations.map((rec) => {
                  const st = stores.find((s) => s.id === rec.storeId);
                  const zoneName = ZONE_MAP[rec.zoneId]?.name ?? rec.zoneId;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onSelectRecord(rec)}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-xs hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900">
                          {st?.name ?? rec.storeId} · {zoneName}
                        </div>
                        <div className="mt-0.5 text-slate-500">
                          {rec.inspector} · {formatShortDateTime(rec.recordedAt)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-semibold text-red-700 tabular-nums">
                          {rec.score} 分
                        </div>
                        <div className="text-[11px] text-amber-700">
                          {rec.remediationStatus === 'pending' ? '待整改' : '待复核'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </article>
    </div>
  );
}
