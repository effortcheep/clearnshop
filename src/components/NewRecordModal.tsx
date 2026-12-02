import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  SHIFTS,
  ShiftName,
  StoreInfo,
  ZONE_DEFINITIONS,
  ZONE_MAP,
  ZoneId,
} from '../types/cleaning';

interface NewRecordModalProps {
  open: boolean;
  stores: StoreInfo[];
  threshold: number;
  onClose: () => void;
  onSubmit: (payload: {
    storeId: string;
    zoneId: ZoneId;
    shift: ShiftName;
    inspector: string;
    durationMinutes: number;
    onTime: boolean;
    reviewNote: string;
    checklist: { id: string; passed: boolean; note?: string }[];
  }) => Promise<void>;
}

export function NewRecordModal({
  open,
  stores,
  threshold,
  onClose,
  onSubmit,
}: NewRecordModalProps) {
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [zoneId, setZoneId] = useState<ZoneId>('kitchen_prep');
  const [shift, setShift] = useState<ShiftName>('早班开档');
  const [inspector, setInspector] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(32);
  const [onTime, setOnTime] = useState(true);
  const [reviewNote, setReviewNote] = useState('');
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentZone = ZONE_MAP[zoneId];

  const itemStates = useMemo(() => {
    return currentZone.checklistTemplates.map((tpl) => ({
      ...tpl,
      passed: checkedMap[tpl.id] ?? true,
    }));
  }, [currentZone, checkedMap]);

  const previewScore = useMemo(() => {
    const total = itemStates.reduce((s, item) => s + item.weight, 0);
    const earned = itemStates.reduce(
      (s, item) => s + (item.passed ? item.weight : 0),
      0
    );
    return total > 0 ? Math.round((earned / total) * 100) : 100;
  }, [itemStates]);

  if (!open) return null;

  const handleZoneChange = (nextZone: ZoneId) => {
    setZoneId(nextZone);
    setDurationMinutes(ZONE_MAP[nextZone].standardDurationMinutes);
    setCheckedMap({});
  };

  const toggleItem = (id: string) => {
    setCheckedMap((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? true),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspector.trim()) {
      setError('请填写执行人姓名');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        storeId: storeId || stores[0]?.id || '',
        zoneId,
        shift,
        inspector: inspector.trim(),
        durationMinutes,
        onTime,
        reviewNote: reviewNote.trim(),
        checklist: itemStates.map((item) => ({
          id: item.id,
          passed: item.passed,
          note: item.passed ? undefined : '巡检手动标记未达标',
        })),
      });
      setInspector('');
      setReviewNote('');
      setCheckedMap({});
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px]">
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="录入门店清洁记录"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              录入门店清洁巡检记录
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              提交后将自动同步至全网对比报表与合规趋势曲线
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                门店
              </label>
              <select
                value={storeId || stores[0]?.id || ''}
                onChange={(e) => setStoreId(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                清洁分区
              </label>
              <select
                value={zoneId}
                onChange={(e) => handleZoneChange(e.target.value as ZoneId)}
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {ZONE_DEFINITIONS.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                作业班次
              </label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as ShiftName)}
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                清洁执行人
              </label>
              <input
                type="text"
                required
                value={inspector}
                onChange={(e) => setInspector(e.target.value)}
                placeholder="例如：张思远"
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                作业耗时（分钟）
              </label>
              <input
                type="number"
                min={5}
                max={180}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={onTime}
                  onChange={(e) => setOnTime(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>按标准时间窗完成</span>
              </label>
            </div>
          </div>

          {/* Interactive SOP Checklist */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {currentZone.name} SOP 核验项（取消勾选即记扣分）
              </span>
              <span
                className={`font-mono text-sm font-semibold tabular-nums ${
                  previewScore >= threshold
                    ? 'text-emerald-700'
                    : previewScore >= 78
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                预估得分 {previewScore} 分
              </span>
            </div>

            <div className="mt-2.5 divide-y divide-slate-100 rounded-md border border-slate-200">
              {itemStates.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={item.passed}
                      onChange={() => toggleItem(item.id)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span className="text-sm text-slate-800">{item.label}</span>
                  </div>
                  <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                    {item.weight}分
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              备注说明（选填）
            </label>
            <input
              type="text"
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="补充现场情况或特殊处理说明"
              className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-700">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? '正在保存...' : '提交并同步'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
