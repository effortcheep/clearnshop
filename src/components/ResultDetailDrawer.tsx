import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { ManualLabel, MatchResultRow } from '../types/address';
import { normalizeText } from '../utils/addressEngine';

interface ResultDetailDrawerProps {
  row: MatchResultRow | null;
  threshold: number;
  onClose: () => void;
  onSaveLabel: (rowId: string, label: ManualLabel, note: string) => void;
}

export function ResultDetailDrawer({
  row,
  threshold,
  onClose,
  onSaveLabel,
}: ResultDetailDrawerProps) {
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [note, setNote] = useState(row?.manualNote ?? '');

  if (!row) return null;

  const activeCand = row.top3Candidates[candidateIdx] ?? row.top3Candidates[0];

  const fieldDiffs = activeCand
    ? [
        { label: '省 (prov)', ext: row.queryStructured.prov, db: activeCand.prov },
        { label: '市 (city)', ext: row.queryStructured.city, db: activeCand.city },
        { label: '区县 (district)', ext: row.queryStructured.district, db: activeCand.district, hardRule: true },
        { label: '道路 (road)', ext: row.queryStructured.road, db: activeCand.road },
        { label: '门牌号 (no)', ext: row.queryStructured.no, db: activeCand.no, hardRule: true },
        { label: 'POI', ext: row.queryStructured.poi, db: activeCand.poi },
        { label: '楼栋 (houseno)', ext: row.queryStructured.houseno, db: activeCand.houseno, hardRule: true },
        { label: '单元 (cellno)', ext: row.queryStructured.cellno, db: activeCand.cellno, hardRule: true },
        { label: '楼层房号 (floorno)', ext: row.queryStructured.floorno, db: activeCand.floorno, hardRule: true },
        { label: '交叉路口 (intersection)', ext: row.queryStructured.intersection, db: activeCand.intersection },
        { label: '方位距离 (distance)', ext: row.queryStructured.distance, db: activeCand.distance },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="比对结果详情核查"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="font-mono text-xs text-slate-400 tabular-nums">
              第 {row.rowIndex} 行 · 旧规则：{row.matchStatus}
            </div>
            <h2 className="mt-0.5 truncate text-base font-semibold text-slate-900">
              {row.queryName || '未命名外部地址'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{row.queryAddress}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Decision Verdict Summary */}
          <section className="grid grid-cols-3 gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="text-xs text-slate-500">最终判定</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  row.finalDecision === '是'
                    ? 'text-emerald-700'
                    : row.finalDecision === '否'
                      ? 'text-red-700'
                      : 'text-slate-400'
                }`}
              >
                {row.finalDecision || '空（未匹配）'}
              </div>
              <div className="mt-0.5 text-xs text-slate-600">{row.decisionReason}</div>
            </div>

            <div>
              <div className="text-xs text-slate-500">同址置信度 / 阈值</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {row.confidence !== null ? row.confidence.toFixed(3) : '--'}
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  / {threshold.toFixed(2)}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                向量 {row.vectorScore.toFixed(4)} · 综合 {row.compositeScore.toFixed(4)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">GPS 距离 (GCJ02)</div>
              <div
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  row.gpsDistanceM !== null && row.gpsDistanceM > 2000
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {row.gpsDistanceM !== null ? `${row.gpsDistanceM} m` : '未提供'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {row.gpsDistanceM !== null && row.gpsDistanceM <= 100
                  ? '≤100m 强一致信号'
                  : row.gpsDistanceM !== null && row.gpsDistanceM > 2000
                    ? '>2km 触发硬规则否决'
                    : '常规参考距离'}
              </div>
            </div>
          </section>

          {/* Top 3 Candidates Switcher */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Top3 召回候选门店（点击切换下方字段比对）
              </h3>
              <span className="text-xs text-slate-400">
                查看是否存在同址多店或候选歧义
              </span>
            </div>

            {row.top3Candidates.length === 0 ? (
              <p className="text-xs text-slate-500">本次未召回有效系统库候选。</p>
            ) : (
              <div className="divide-y divide-slate-200 rounded-md border border-slate-200">
                {row.top3Candidates.map((cand, idx) => {
                  const selected = idx === candidateIdx;
                  return (
                    <button
                      key={`${cand.storeId}-${idx}`}
                      type="button"
                      onClick={() => setCandidateIdx(idx)}
                      className={`flex w-full items-start justify-between gap-4 px-3.5 py-2.5 text-left text-xs transition-colors ${
                        selected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-teal-800 tabular-nums">
                            Top{idx + 1}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {cand.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            主键 {cand.storeId} · 源ID {cand.sourceIds.join(',')}
                          </span>
                        </div>
                        <div className="mt-0.5 text-slate-600 truncate">
                          {cand.address}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-semibold text-slate-900">
                          vec {cand.vectorScore.toFixed(3)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {cand.gpsDistanceM !== null ? `${cand.gpsDistanceM}m` : '无GPS'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Structured Field-by-Field Diff Table */}
          {activeCand && (
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                结构化地址逐字段核验（外部地址 vs Top{candidateIdx + 1} 候选）
              </h3>
              <div className="overflow-hidden rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                      <th className="w-36 py-2 pl-3 pr-2">结构字段</th>
                      <th className="px-2 py-2">外部上传地址</th>
                      <th className="px-2 py-2">系统总库候选</th>
                      <th className="py-2 pl-2 pr-3 text-right">核验结果</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fieldDiffs.map((f) => {
                      const hasBoth = Boolean(f.ext && f.db);
                      const same =
                        hasBoth && normalizeText(f.ext) === normalizeText(f.db);
                      const conflict = hasBoth && !same;
                      return (
                        <tr key={f.label}>
                          <td className="py-2 pl-3 pr-2 font-medium text-slate-600">
                            {f.label}
                          </td>
                          <td className="px-2 py-2 text-slate-800">
                            {f.ext || <span className="text-slate-300">--</span>}
                          </td>
                          <td className="px-2 py-2 text-slate-800">
                            {f.db || <span className="text-slate-300">--</span>}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                            {same ? (
                              <span className="font-medium text-emerald-700">一致</span>
                            ) : conflict ? (
                              <span
                                className={
                                  f.hardRule
                                    ? 'font-semibold text-red-700'
                                    : 'font-medium text-amber-700'
                                }
                              >
                                {f.hardRule ? '硬规则冲突' : '存在差异'}
                              </span>
                            ) : (
                              <span className="text-slate-400">单侧缺省</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs space-y-1">
                <div>
                  <span className="text-slate-400">外部规范地址：</span>
                  <span className="text-slate-800">
                    {row.queryStructured.canonical_address}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">总库规范地址：</span>
                  <span className="text-slate-800">{activeCand.canonicalAddress}</span>
                </div>
              </div>
            </section>
          )}

          {/* Optional Human Audit Note */}
          <section className="space-y-2">
            <label
              htmlFor="audit-note-input"
              className="block text-sm font-semibold text-slate-900"
            >
              人工复核标注（用于沉淀 labels/标注任务表，可选）
            </label>
            <input
              id="audit-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：同一商场不同楼层铺位 / BD09 坐标漂移已确认同店..."
              className="w-full rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </section>
        </div>

        {/* Footer Audit Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
          <button
            type="button"
            onClick={() => onSaveLabel(row.rowId, null, '')}
            className="text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            清除人工标注
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSaveLabel(row.rowId, 0, note)}
              className={`rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
                row.manualLabel === 0
                  ? 'border-red-700 bg-red-700 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              标注非同一门店 (0)
            </button>
            <button
              type="button"
              onClick={() => onSaveLabel(row.rowId, 1, note)}
              className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium transition-colors ${
                row.manualLabel === 1
                  ? 'bg-emerald-700 text-white'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>确认同一门店 (1)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
