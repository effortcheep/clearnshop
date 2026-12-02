import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import {
  CleaningRecord,
  ComplianceStatus,
  StoreInfo,
  ZONE_DEFINITIONS,
  ZONE_MAP,
  ZoneId,
} from '../types/cleaning';
import {
  formatShortDateTime,
  sourceLabel,
  statusLabel,
} from '../utils/analytics';

interface RecordsViewProps {
  stores: StoreInfo[];
  records: CleaningRecord[];
  initialStoreFilter?: string;
  onSelectRecord: (record: CleaningRecord) => void;
  onOpenNewRecord: () => void;
}

export function RecordsView({
  stores,
  records,
  initialStoreFilter = 'all',
  onSelectRecord,
  onOpenNewRecord,
}: RecordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ComplianceStatus>('all');
  const [storeFilter, setStoreFilter] = useState<string>(initialStoreFilter);
  const [zoneFilter, setZoneFilter] = useState<'all' | ZoneId>('all');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const storeMap = useMemo(() => {
    const map = new Map<string, StoreInfo>();
    stores.forEach((s) => map.set(s.id, s));
    return map;
  }, [stores]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (storeFilter !== 'all' && r.storeId !== storeFilter) return false;
      if (zoneFilter !== 'all' && r.zoneId !== zoneFilter) return false;
      if (q) {
        const st = storeMap.get(r.storeId);
        const zoneName = ZONE_MAP[r.zoneId]?.name ?? '';
        const haystack =
          `${r.id} ${st?.name ?? ''} ${st?.code ?? ''} ${r.inspector} ${zoneName} ${r.reviewNote ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, statusFilter, storeFilter, zoneFilter, searchQuery, storeMap]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredRecords.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const statusTextClass = (status: ComplianceStatus) => {
    if (status === 'compliant') return 'text-emerald-700 font-medium';
    if (status === 'review') return 'text-amber-700 font-medium';
    return 'text-red-700 font-semibold';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            门店清洁记录台账
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            共筛选出{' '}
            <span className="font-mono font-medium text-slate-800 tabular-nums">
              {filteredRecords.length}
            </span>{' '}
            条同步记录 · 点击任意记录行可核查 SOP 细项并发起整改
          </p>
        </div>

        {/* Status Segmented Tabs */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(
            [
              { id: 'all', label: '全部记录' },
              { id: 'compliant', label: '合规达标' },
              { id: 'review', label: '待复核' },
              { id: 'non_compliant', label: '不合规' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="搜索记录编号、门店名称、执行人或备注..."
            className="w-full rounded-md border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-slate-400 shrink-0" />
          <select
            aria-label="按门店筛选"
            value={storeFilter}
            onChange={(e) => {
              setStoreFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">全部门店 ({stores.length})</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="按清洁分区筛选"
            value={zoneFilter}
            onChange={(e) => {
              setZoneFilter(e.target.value as 'all' | ZoneId);
              setPage(1);
            }}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">全部清洁分区</option>
            {ZONE_DEFINITIONS.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>

          {(storeFilter !== 'all' ||
            zoneFilter !== 'all' ||
            statusFilter !== 'all' ||
            searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setStoreFilter('all');
                setZoneFilter('all');
                setStatusFilter('all');
                setSearchQuery('');
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
            >
              重置筛选
            </button>
          )}
        </div>
      </div>

      {/* High-Density Records Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-6">
            <p className="text-sm font-medium text-slate-800">
              当前筛选条件下暂无清洁记录
            </p>
            <p className="mt-1 text-xs text-slate-500">
              您可以调整筛选条件，或立即手动录入一条门店清洁记录。
            </p>
            <button
              type="button"
              onClick={onOpenNewRecord}
              className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors"
            >
              录入首条记录
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-5 pr-3 whitespace-nowrap">记录编号</th>
                    <th className="px-3 py-3 whitespace-nowrap">门店</th>
                    <th className="px-3 py-3 whitespace-nowrap">清洁分区 / 班次</th>
                    <th className="px-3 py-3 whitespace-nowrap">执行人</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">合规得分</th>
                    <th className="px-3 py-3 whitespace-nowrap">合规状态</th>
                    <th className="px-3 py-3 whitespace-nowrap">按时 / 耗时</th>
                    <th className="px-3 py-3 whitespace-nowrap">来源 / 整改</th>
                    <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      提交时间
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageItems.map((rec) => {
                    const st = storeMap.get(rec.storeId);
                    const zone = ZONE_MAP[rec.zoneId];
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => onSelectRecord(rec)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="py-2.5 pl-5 pr-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {rec.id}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-medium text-slate-900">
                            {st?.name ?? rec.storeId}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                          <span>{zone?.name ?? rec.zoneId}</span>
                          <span className="mx-1.5 text-slate-300">/</span>
                          <span className="text-slate-500">{rec.shift}</span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                          {rec.inspector}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                            rec.score >= 90
                              ? 'font-semibold text-slate-900'
                              : rec.score >= 78
                                ? 'font-semibold text-amber-700'
                                : 'font-semibold text-red-700'
                          }`}
                        >
                          {rec.score} 分
                        </td>
                        <td
                          className={`px-3 py-2.5 text-xs whitespace-nowrap ${statusTextClass(
                            rec.status
                          )}`}
                        >
                          {statusLabel(rec.status)}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          <span
                            className={
                              rec.onTime ? 'text-slate-700' : 'text-amber-700 font-medium'
                            }
                          >
                            {rec.onTime ? '按时' : '超时'}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-mono tabular-nums">
                            {rec.durationMinutes}m
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                          <span>{sourceLabel(rec.source)}</span>
                          {rec.remediationStatus !== 'none' && (
                            <>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span
                                className={
                                  rec.remediationStatus === 'pending'
                                    ? 'text-red-700 font-medium'
                                    : 'text-emerald-700'
                                }
                              >
                                {rec.remediationStatus === 'pending'
                                  ? '待整改'
                                  : '已闭环'}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatShortDateTime(rec.recordedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                第 {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, filteredRecords.length)} 条，共{' '}
                {filteredRecords.length} 条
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
