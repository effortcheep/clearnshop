import { useMemo, useState } from 'react';
import { ArrowLeft, Download, Search } from 'lucide-react';
import {
  MatchBatch,
  MatchResultRow,
} from '../types/address';
import { downloadCsvFile } from '../utils/fileParser';

interface MatchResultsViewProps {
  batch: MatchBatch | null;
  onSelectRow: (row: MatchResultRow) => void;
  onBackToList: () => void;
}

type AuditFilter =
  | 'all'
  | 'yes'
  | 'no'
  | 'conflict'
  | 'near_threshold'
  | 'review_yes'
  | 'unmatched';

export function MatchResultsView({
  batch,
  onSelectRow,
  onBackToList,
}: MatchResultsViewProps) {
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');
  const [reasonFilter, setReasonFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const reasonCounts = useMemo(() => {
    if (!batch) return [];
    const map = new Map<string, number>();
    for (const r of batch.results) {
      if (r.decisionReason) {
        map.set(r.decisionReason, (map.get(r.decisionReason) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [batch]);

  const filteredRows = useMemo(() => {
    if (!batch) return [];
    const q = searchQuery.trim().toLowerCase();
    return batch.results.filter((r) => {
      if (auditFilter === 'yes' && r.finalDecision !== '是') return false;
      if (auditFilter === 'no' && r.finalDecision !== '否') return false;
      if (
        auditFilter === 'conflict' &&
        !(r.matchStatus === '匹配' && r.finalDecision === '否')
      ) {
        return false;
      }
      if (
        auditFilter === 'near_threshold' &&
        !(
          r.confidence !== null &&
          Math.abs(r.confidence - batch.threshold) <= 0.05
        )
      ) {
        return false;
      }
      if (
        auditFilter === 'review_yes' &&
        !(r.matchStatus === '需复核' && r.finalDecision === '是')
      ) {
        return false;
      }
      if (auditFilter === 'unmatched' && r.matchStatus !== '未匹配') {
        return false;
      }
      if (reasonFilter !== 'all' && r.decisionReason !== reasonFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${r.queryName} ${r.queryAddress} ${r.matchedStoreName} ${r.matchedStoreAddress} ${r.matchedStoreId} ${r.decisionReason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [batch, auditFilter, reasonFilter, searchQuery]);

  if (!batch) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          未选择对比数据批次
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          请返回对比数据列表，点击已完成的比对任务查看详细结果。
        </p>
        <button
          type="button"
          onClick={onBackToList}
          className="mt-5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
        >
          返回对比数据
        </button>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredRows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const exportFullResults = () => {
    const appendHeaders = [
      '匹配状态',
      '综合分',
      '向量相似度',
      '门牌号一致',
      '路名一致',
      'GPS距离(m)',
      '去重主键ID',
      '源门店ID列表',
      '匹配门店名称',
      '匹配门店地址',
      'Top3候选',
      '最终判定',
      '同址置信度',
      '判定理由',
      '人工复核label',
      '人工复核备注',
    ];
    const headers = [...batch.originalHeaders, ...appendHeaders];
    const rows = filteredRows.map((r) => {
      const origVals = batch.originalHeaders.map((h) => r.rawRow[h] ?? '');
      const top3Str = r.top3Candidates
        .map(
          (c, i) =>
            `${i + 1}.[${c.storeId}]${c.name}(${c.address})|vec=${c.vectorScore.toFixed(3)}`
        )
        .join(' ; ');
      return [
        ...origVals,
        r.matchStatus,
        r.compositeScore.toFixed(4),
        r.vectorScore.toFixed(4),
        r.noMatch === null ? '' : r.noMatch ? '是' : '否',
        r.roadMatch === null ? '' : r.roadMatch ? '是' : '否',
        r.gpsDistanceM ?? '',
        r.matchedStoreId,
        r.matchedSourceIds.join(';'),
        r.matchedStoreName,
        r.matchedStoreAddress,
        top3Str,
        r.finalDecision,
        r.confidence !== null ? r.confidence.toFixed(3) : '',
        r.decisionReason,
        r.manualLabel === null ? '' : r.manualLabel,
        r.manualNote,
      ];
    });
    const baseName = batch.fileName.replace(/\.(xlsx|csv)$/i, '');
    downloadCsvFile(`${baseName}_final_比对结果.csv`, headers, rows);
  };

  const exportAuditLabels = () => {
    const auditTarget = batch.results.filter(
      (r) =>
        r.manualLabel !== null ||
        (r.matchStatus === '匹配' && r.finalDecision === '否') ||
        (r.confidence !== null && Math.abs(r.confidence - batch.threshold) <= 0.05)
    );
    const headers = [
      '行号',
      '外部门店名称',
      '外部原始地址',
      '匹配门店ID',
      '匹配门店名称',
      '匹配门店地址',
      '匹配状态',
      '最终判定',
      '同址置信度',
      '判定理由',
      'GPS距离(m)',
      'label',
      '复核备注',
    ];
    const rows = auditTarget.map((r) => [
      r.rowIndex,
      r.queryName,
      r.queryAddress,
      r.matchedStoreId,
      r.matchedStoreName,
      r.matchedStoreAddress,
      r.matchStatus,
      r.finalDecision,
      r.confidence !== null ? r.confidence.toFixed(3) : '',
      r.decisionReason,
      r.gpsDistanceM ?? '',
      r.manualLabel === null ? '' : r.manualLabel,
      r.manualNote,
    ]);
    downloadCsvFile('标注复核任务表.csv', headers, rows);
  };

  const yesRate =
    batch.totalRows > 0
      ? ((batch.yesCount / batch.totalRows) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToList}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-700 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回对比数据列表</span>
          </button>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {batch.fileName} · 比对结果
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            工作表 {batch.sheetName}
            <span className="mx-1.5 text-slate-300">·</span>
            解析引擎 {batch.parserBackend}
            <span className="mx-1.5 text-slate-300">·</span>
            阈值 <span className="font-mono tabular-nums">{batch.threshold.toFixed(2)}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            GPS {batch.useGps ? '已启用' : '未启用'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportAuditLabels}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出复核标注表</span>
          </button>
          <button
            type="button"
            onClick={exportFullResults}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出完整结果 CSV ({filteredRows.length})</span>
          </button>
        </div>
      </div>

      {/* 5-Column Flat KPI Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 lg:divide-x">
        <div className="p-4">
          <div className="text-xs text-slate-500">比对总行数</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {batch.totalRows}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            未匹配无候选 {batch.unmatchedCount} 条
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setAuditFilter('yes');
            setPage(1);
          }}
          className="p-4 text-left hover:bg-slate-50/80 transition-colors"
        >
          <div className="text-xs text-slate-500">最终判定 = 是</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {batch.yesCount}
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {yesRate}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            自动确认同一门店/地址
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setAuditFilter('no');
            setPage(1);
          }}
          className="p-4 text-left hover:bg-slate-50/80 transition-colors"
        >
          <div className="text-xs text-slate-500">最终判定 = 否</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-800 tabular-nums">
            {batch.noCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            含硬规则否决及低置信度
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setAuditFilter('conflict');
            setPage(1);
          }}
          className="p-4 text-left hover:bg-slate-50/80 transition-colors"
        >
          <div className="text-xs text-slate-500">规则冲突（优先复核）</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              batch.conflictCount > 0 ? 'text-red-700' : 'text-slate-400'
            }`}
          >
            {batch.conflictCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            旧规则「匹配」但最终判定「否」
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setAuditFilter('near_threshold');
            setPage(1);
          }}
          className="p-4 text-left hover:bg-slate-50/80 transition-colors"
        >
          <div className="text-xs text-slate-500">阈值边界（±0.05）</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              batch.nearThresholdCount > 0 ? 'text-amber-700' : 'text-slate-400'
            }`}
          >
            {batch.nearThresholdCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            置信度靠近 {batch.threshold.toFixed(2)}，建议抽看
          </div>
        </button>
      </section>

      {/* Audit Filter Bar + Reason Selector */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: `全部 (${batch.totalRows})` },
                { id: 'yes', label: `判是 (${batch.yesCount})` },
                { id: 'no', label: `判否 (${batch.noCount})` },
                { id: 'conflict', label: `规则冲突 (${batch.conflictCount})` },
                { id: 'near_threshold', label: `阈值边界 (${batch.nearThresholdCount})` },
                { id: 'review_yes', label: '需复核判是' },
                { id: 'unmatched', label: `未匹配 (${batch.unmatchedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAuditFilter(tab.id);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  auditFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
            <select
              aria-label="按判定理由筛选"
              value={reasonFilter}
              onChange={(e) => {
                setReasonFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">全部判定理由</option>
              {reasonCounts.map(([reason, cnt]) => (
                <option key={reason} value={reason}>
                  {reason} ({cnt})
                </option>
              ))}
            </select>

            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索门店名、地址或ID..."
                className="w-full rounded-md border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* High-Density Match Results Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">
            当前筛选条件下无匹配结果，请切换筛选标签查看。
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                    <th className="py-3 pl-5 pr-2 whitespace-nowrap">#</th>
                    <th className="px-3 py-3">外部门店与地址</th>
                    <th className="px-3 py-3">系统库匹配门店与地址</th>
                    <th className="px-3 py-3 whitespace-nowrap">最终判定</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">同址置信度</th>
                    <th className="px-3 py-3 whitespace-nowrap">判定理由</th>
                    <th className="px-3 py-3 whitespace-nowrap">旧规则状态</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">向量 / 综合分</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">GPS距离</th>
                    <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">人工复核</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageItems.map((row) => {
                    const isConflict =
                      row.matchStatus === '匹配' && row.finalDecision === '否';
                    const isNear =
                      row.confidence !== null &&
                      Math.abs(row.confidence - batch.threshold) <= 0.05;
                    return (
                      <tr
                        key={row.rowId}
                        onClick={() => onSelectRow(row)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="py-3 pl-5 pr-2 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                          {row.rowIndex}
                        </td>
                        <td className="px-3 py-3 max-w-[260px]">
                          <div className="font-medium text-slate-900 truncate" title={row.queryName}>
                            {row.queryName || '（未提供名称）'}
                          </div>
                          <div className="mt-0.5 text-slate-500 truncate" title={row.queryAddress}>
                            {row.queryAddress}
                          </div>
                        </td>
                        <td className="px-3 py-3 max-w-[270px]">
                          {row.matchedStoreId ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-slate-900 truncate" title={row.matchedStoreName}>
                                  {row.matchedStoreName}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                                  #{row.matchedStoreId}
                                </span>
                              </div>
                              <div className="mt-0.5 text-slate-500 truncate" title={row.matchedStoreAddress}>
                                {row.matchedStoreAddress}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-400">-- 无匹配候选 --</span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {row.finalDecision === '是' ? (
                            <span className="font-semibold text-emerald-700">是 · 同址</span>
                          ) : row.finalDecision === '否' ? (
                            <span className="font-semibold text-red-700">否 · 排除</span>
                          ) : (
                            <span className="text-slate-400">空</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.confidence !== null ? (
                            <span
                              className={
                                isNear
                                  ? 'font-semibold text-amber-700'
                                  : row.confidence >= batch.threshold
                                    ? 'font-semibold text-slate-900'
                                    : 'text-slate-600'
                              }
                            >
                              {row.confidence.toFixed(3)}
                            </span>
                          ) : (
                            <span className="text-slate-400">--</span>
                          )}
                        </td>
                        <td className="px-3 py-3 max-w-[190px]">
                          <span
                            className={`block truncate ${
                              row.decisionReason.startsWith('硬规则:')
                                ? 'font-medium text-red-700'
                                : isConflict
                                  ? 'font-medium text-amber-700'
                                  : 'text-slate-700'
                            }`}
                            title={row.decisionReason}
                          >
                            {row.decisionReason}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={
                              isConflict
                                ? 'font-semibold text-amber-700'
                                : row.matchStatus === '匹配'
                                  ? 'text-slate-700'
                                  : 'text-slate-500'
                            }
                          >
                            {row.matchStatus}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {row.vectorScore.toFixed(3)} / {row.compositeScore.toFixed(3)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.gpsDistanceM !== null ? (
                            <span
                              className={
                                row.gpsDistanceM > 2000
                                  ? 'font-semibold text-red-700'
                                  : row.gpsDistanceM <= 100
                                    ? 'text-emerald-700'
                                    : 'text-slate-600'
                              }
                            >
                              {row.gpsDistanceM >= 1000
                                ? `${(row.gpsDistanceM / 1000).toFixed(2)}km`
                                : `${row.gpsDistanceM}m`}
                            </span>
                          ) : (
                            <span className="text-slate-400">--</span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          {row.manualLabel === 1 ? (
                            <span className="font-medium text-emerald-700">已标同址</span>
                          ) : row.manualLabel === 0 ? (
                            <span className="font-medium text-red-700">已标非同址</span>
                          ) : (
                            <span className="text-teal-700 hover:underline">核查</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                显示第 {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, filteredRows.length)} 条，共{' '}
                {filteredRows.length} 条 · 点击任意行查看结构化字段比对与 Top3 候选
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  上一页
                </button>
                <span className="font-mono tabular-nums text-slate-700">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
