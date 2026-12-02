import { useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import {
  CleaningRecord,
  StoreInfo,
  SyncConfig,
  SyncLogEntry,
} from '../types/cleaning';
import { formatShortDateTime, formatTimeOnly } from '../utils/analytics';

interface SyncCenterViewProps {
  stores: StoreInfo[];
  records: CleaningRecord[];
  syncLogs: SyncLogEntry[];
  syncConfig: SyncConfig;
  isSyncing: boolean;
  sseConnected: boolean;
  onSyncAll: () => Promise<void>;
  onSyncStore: (storeId: string) => Promise<void>;
  onUpdateConfig: (partial: Partial<SyncConfig>) => Promise<void>;
  onImportCsv: (csvText: string) => Promise<{ importedCount: number; skipped: number }>;
}

const SAMPLE_CSV = `门店编码,清洁分区,班次,执行人,得分,是否按时,耗时分钟
SH-001,后厨操作台,早班开档,王佳宁,96,是,32
SZ-001,排水与地漏,晚间收档,黄子豪,76,否,41
BJ-002,冷链冰箱,午市交接,马跃进,84,是,27`;

export function SyncCenterView({
  stores,
  records,
  syncLogs,
  syncConfig,
  isSyncing,
  sseConnected,
  onSyncAll,
  onSyncStore,
  onUpdateConfig,
  onImportCsv,
}: SyncCenterViewProps) {
  const [syncingStoreId, setSyncingStoreId] = useState<string | null>(null);
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const todayPrefix = new Date().toISOString().slice(0, 10);

  const handleSingleSync = async (storeId: string) => {
    setSyncingStoreId(storeId);
    try {
      await onSyncStore(storeId);
    } finally {
      setSyncingStoreId(null);
    }
  };

  const handleCsvSubmit = async () => {
    if (!csvText.trim()) return;
    setImporting(true);
    setImportFeedback(null);
    try {
      const res = await onImportCsv(csvText);
      setImportFeedback({
        type: 'success',
        message: `已成功导入 ${res.importedCount} 条记录${res.skipped > 0 ? `，跳过无效行 ${res.skipped} 条` : ''}`,
      });
      setCsvText('');
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '导入失败，请检查 CSV 格式',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const downloadTemplate = () => {
    const blob = new Blob([`\uFEFF${SAMPLE_CSV}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '门店清洁记录导入模板.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const triggerLabel = (by: SyncLogEntry['triggeredBy']) => {
    if (by === 'auto_scheduler') return '定时自动同步';
    if (by === 'manual_all') return '全网手动同步';
    if (by === 'manual_store') return '单店增量同步';
    return 'CSV 批量导入';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            自动同步与终端接入中心
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            实时连接各门店 POS 巡检终端、企业微信表单与 IoT 网关，自动去重入库并触发合规预警
          </p>
        </div>

        <button
          type="button"
          onClick={onSyncAll}
          disabled={isSyncing}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? '正在同步全网...' : '立即全量同步'}</span>
        </button>
      </div>

      {/* Sync Engine Configuration Strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid-cols-3 lg:divide-y-0 lg:divide-x">
        {/* Auto-sync Toggle */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                后台定时自动同步
              </div>
              <div className="mt-1 text-xs text-slate-500">
                推送通道：{sseConnected ? '实时长连接已就绪' : '重连中'} · 上次同步{' '}
                <span className="font-mono tabular-nums">
                  {formatTimeOnly(syncConfig.lastSyncAt)}
                </span>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={syncConfig.autoSyncEnabled}
              onClick={() =>
                onUpdateConfig({ autoSyncEnabled: !syncConfig.autoSyncEnabled })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                syncConfig.autoSyncEnabled ? 'bg-teal-700' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow-xs transition-transform ${
                  syncConfig.autoSyncEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Interval Selector */}
        <div className="p-5">
          <div className="text-sm font-semibold text-slate-900">同步拉取频率</div>
          <div className="mt-2.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { value: 15, label: '15秒' },
                { value: 30, label: '30秒' },
                { value: 60, label: '1分钟' },
                { value: 300, label: '5分钟' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateConfig({ intervalSeconds: opt.value })}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  syncConfig.intervalSeconds === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compliance Threshold Setting */}
        <div className="p-5">
          <div className="text-sm font-semibold text-slate-900">
            全网合规基准线
          </div>
          <div className="mt-2.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {([85, 90, 95] as const).map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => onUpdateConfig({ complianceThreshold: val })}
                className={`flex-1 rounded-md py-1.5 font-mono text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
                  syncConfig.complianceThreshold === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ≥ {val} 分
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Store Terminal Connection Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            各门店终端同步节点状态
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            支持按单个门店立即拉取增量清洁记录，自动校验重复单据并同步至报表
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">门店名称</th>
                <th className="px-3 py-3 whitespace-nowrap">终端编号</th>
                <th className="px-3 py-3 whitespace-nowrap">接入渠道</th>
                <th className="px-3 py-3 whitespace-nowrap">连接状态</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">今日已同步</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">最近同步时间</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stores.map((st) => {
                const todayCount = records.filter(
                  (r) =>
                    r.storeId === st.id && r.recordedAt.startsWith(todayPrefix)
                ).length;
                const busy = syncingStoreId === st.id;
                return (
                  <tr key={st.id} className="hover:bg-slate-50/80">
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{st.name}</span>
                      <span className="ml-2 text-xs text-slate-400">
                        {st.region}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {st.terminalId}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {st.channel}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          st.terminalStatus === 'connected'
                            ? 'font-medium text-emerald-700'
                            : 'font-medium text-amber-700'
                        }
                      >
                        {st.terminalStatus === 'connected' ? '在线正常' : '心跳延迟'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {todayCount} 条
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatShortDateTime(st.lastSyncAt)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busy || isSyncing}
                        onClick={() => handleSingleSync(st.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`}
                        />
                        <span>{busy ? '同步中' : '立即拉取'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-Column Split: CSV Batch Import + Recent Sync Execution Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        {/* CSV Batch Import */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                批量 CSV 清洁记录导入
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                支持离线门店表格数据补录，自动按门店编码与分区匹配校验
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>下载模板</span>
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                <Upload className="h-3.5 w-3.5" />
                <span>选择文件</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={6}
            placeholder={SAMPLE_CSV}
            className="mt-4 w-full flex-1 rounded-md border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCsvText(SAMPLE_CSV)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              填入示例数据测试
            </button>
            <button
              type="button"
              disabled={!csvText.trim() || importing}
              onClick={handleCsvSubmit}
              className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              {importing ? '正在解析入库...' : '解析并同步入库'}
            </button>
          </div>

          {importFeedback && (
            <p
              className={`mt-3 text-xs font-medium ${
                importFeedback.type === 'success'
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              {importFeedback.message}
            </p>
          )}
        </section>

        {/* Sync Execution History */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                同步任务执行日志
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                记录每次定时拉取、手动同步与批量导入的入库与去重明细
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              最近 {syncLogs.length} 次
            </span>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[280px]">
            {syncLogs.map((log) => (
              <div key={log.id} className="py-3 first:pt-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900">
                    {triggerLabel(log.triggeredBy)}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {formatShortDateTime(log.startedAt)} · {log.durationMs}ms
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {log.summary}
                </p>
                <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>门店 {log.storesSynced}</span>
                  <span>·</span>
                  <span className="text-teal-700">新增 +{log.newRecords}</span>
                  <span>·</span>
                  <span>去重 {log.dedupedRecords}</span>
                  {log.anomaliesDetected > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-red-700">
                        预警 {log.anomaliesDetected}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
