import { useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  CleaningRecord,
  RemediationStatus,
  StoreInfo,
  ZONE_MAP,
} from '../types/cleaning';
import {
  formatShortDateTime,
  sourceLabel,
  statusLabel,
} from '../utils/analytics';

interface RecordDetailDrawerProps {
  record: CleaningRecord | null;
  store: StoreInfo | undefined;
  onClose: () => void;
  onUpdateRecord: (
    id: string,
    patch: {
      reviewed?: boolean;
      remediationStatus?: RemediationStatus;
      reviewNote?: string;
    }
  ) => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
}

export function RecordDetailDrawer({
  record,
  store,
  onClose,
  onUpdateRecord,
  onDeleteRecord,
}: RecordDetailDrawerProps) {
  const [noteDraft, setNoteDraft] = useState(record?.reviewNote ?? '');
  const [saving, setSaving] = useState(false);

  if (!record) return null;

  const zone = ZONE_MAP[record.zoneId];

  const handleAction = async (
    patch: {
      reviewed?: boolean;
      remediationStatus?: RemediationStatus;
      reviewNote?: string;
    }
  ) => {
    setSaving(true);
    try {
      await onUpdateRecord(record.id, {
        ...patch,
        reviewNote: noteDraft.trim() || record.reviewNote,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDeleteRecord(record.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="清洁记录核查详情"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <div className="font-mono text-xs text-slate-500 tabular-nums">
              {record.id}
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              {store?.name ?? record.storeId} · {zone?.name ?? record.zoneId}
            </h2>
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
          {/* Key Metadata Strip */}
          <div className="grid grid-cols-3 gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="text-xs text-slate-500">合规得分</div>
              <div
                className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                  record.score >= 90
                    ? 'text-emerald-700'
                    : record.score >= 78
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {record.score} 分
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {statusLabel(record.status)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">作业班次 / 执行人</div>
              <div className="mt-1 text-sm font-medium text-slate-900">
                {record.inspector}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {record.shift} · {record.onTime ? '按时' : '超时'} ({record.durationMinutes}m)
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">同步来源与时间</div>
              <div className="mt-1 text-sm font-medium text-slate-900">
                {sourceLabel(record.source)}
              </div>
              <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                {formatShortDateTime(record.recordedAt)}
              </div>
            </div>
          </div>

          {/* SOP Checklist Inspection */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              SOP 清洁检查项明细
            </h3>
            <div className="mt-3 divide-y divide-slate-100 border-y border-slate-200">
              {record.checklist.map((item) => (
                <div key={item.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm text-slate-800">
                      <span>{item.label}</span>
                      {item.critical && (
                        <span className="ml-2 text-xs text-slate-400">
                          关键控制点
                        </span>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-xs font-medium ${
                        item.passed ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {item.passed ? '通过' : '未通过'}
                    </span>
                  </div>
                  {item.note && (
                    <p className="mt-1 text-xs text-slate-500">{item.note}</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Manager Review Note */}
          <div>
            <label
              htmlFor="review-note-input"
              className="block text-sm font-semibold text-slate-900"
            >
              管理复核与整改批注
            </label>
            <textarea
              id="review-note-input"
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="输入现场复检结论、整改要求或店长确认说明..."
              className="mt-2 w-full rounded-md border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                当前复核状态：{record.reviewed ? '已复核' : '待复核'} · 整改状态：
                {record.remediationStatus === 'pending'
                  ? '待整改'
                  : record.remediationStatus === 'resolved'
                    ? '已闭环'
                    : '无需整改'}
              </span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>删除记录</span>
          </button>

          <div className="flex items-center gap-2">
            {record.remediationStatus !== 'pending' && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  handleAction({ remediationStatus: 'pending', reviewed: false })
                }
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                发起整改
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                handleAction({
                  reviewed: true,
                  remediationStatus:
                    record.remediationStatus === 'pending'
                      ? 'resolved'
                      : record.remediationStatus,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>
                {record.remediationStatus === 'pending'
                  ? '确认整改闭环'
                  : '保存并标记复核'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
