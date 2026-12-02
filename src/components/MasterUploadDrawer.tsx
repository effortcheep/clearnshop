import { useRef, useState } from 'react';
import { Download, FileUp, X } from 'lucide-react';
import { MasterImportSummary, ParserBackend } from '../types/address';
import {
  extractRecordsFromSheet,
  parseUploadedTableFile,
} from '../utils/fileParser';
import { SAMPLE_MASTER_CSV } from '../utils/addressEngine';

interface MasterUploadDrawerProps {
  open: boolean;
  importHistory: MasterImportSummary[];
  onClose: () => void;
  onImportMasterRows: (
    rows: Record<string, string>[],
    mode: 'merge' | 'rebuild',
    parserBackend: ParserBackend,
    fileName: string,
    rawFile?: File
  ) => Promise<MasterImportSummary>;
}

export function MasterUploadDrawer({
  open,
  importHistory,
  onClose,
  onImportMasterRows,
}: MasterUploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadMode, setUploadMode] = useState<'merge' | 'rebuild'>('merge');
  const [parserBackend, setParserBackend] = useState<ParserBackend>('structbert');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  if (!open) return null;

  const handleFileProcess = async (file: File) => {
    setUploading(true);
    setFeedback(null);
    try {
      const wb = await parseUploadedTableFile(file);
      const sheet = wb.sheets[0];
      const { records } = extractRecordsFromSheet(sheet, 1);
      if (records.length === 0) {
        throw new Error('文件中未解析到有效数据行，请检查 CSV 表头格式');
      }
      const summary = await onImportMasterRows(
        records,
        uploadMode,
        parserBackend,
        file.name,
        file
      );
      setFeedback({
        type: 'success',
        message: `${uploadMode === 'merge' ? '增量合并' : '全量重建'}成功：读取 ${summary.rawRows} 行，合并重复 ${summary.mergedDuplicates} 条，当前总库共 ${summary.uniqueStoresAfter} 家唯一门店。`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '总库 CSV 解析失败',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([`\uFEFF${SAMPLE_MASTER_CSV}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data_总库模板.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--';
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="上传更新总库 CSV"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              上传 CSV 更新系统总库
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              按「门店名称 + 地址」自动去重并合并源 ID 与任务 ID
            </p>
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
          {/* Mode & Parser Controls */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                入库更新方式
              </label>
              <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setUploadMode('merge')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    uploadMode === 'merge'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  增量合并更新（推荐）
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('rebuild')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    uploadMode === 'rebuild'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  全量覆盖重建
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {uploadMode === 'merge'
                  ? '保留当前总库门店，自动将同名称+地址的新记录合并至 source_ids 与 taskids。'
                  : '使用新上传 CSV 覆盖重建当前总库（与 pipeline.py build 行为一致）。'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                地址结构化解析引擎
              </label>
              <select
                value={parserBackend}
                onChange={(e) => setParserBackend(e.target.value as ParserBackend)}
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
              >
                <option value="structbert">StructBERT（标准快速结构化，推荐）</option>
                <option value="qwen3">Qwen3-4B（精细结构化，耗时较长）</option>
                <option value="none">仅标准清洗（不提取结构字段）</option>
              </select>
            </div>
          </div>

          {/* Dropzone */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                选择总库文件（支持 UTF-8 / GBK）
              </span>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
              >
                <Download className="h-3.5 w-3.5" />
                <span>下载标准 CSV 模板</span>
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileProcess(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
                dragActive
                  ? 'border-teal-600 bg-teal-50/50'
                  : 'border-slate-300 bg-slate-50/60 hover:border-teal-600/70 hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileProcess(file);
                  e.target.value = '';
                }}
              />
              <FileUp className="mx-auto h-6 w-6 text-teal-700" />
              <p className="mt-2.5 text-sm font-medium text-slate-900">
                {uploading
                  ? '正在解析并去重入库...'
                  : '拖拽总库 CSV / XLSX 文件到此处，或点击浏览'}
              </p>
              <p className="mt-1.5 font-mono text-[11px] text-slate-400 break-all">
                表头：省,市,区,id,marketname,address,longitude,latitude,lon_gd,lat_gd,taskid
              </p>
            </div>

            {feedback && (
              <p
                className={`mt-3 text-xs font-medium ${
                  feedback.type === 'success' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {feedback.message}
              </p>
            )}
          </div>

          {/* Recent Import Logs */}
          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold text-slate-900">
              最近总库更新记录
            </h3>
            {importHistory.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">暂无更新记录</p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100 border-y border-slate-100">
                {importHistory.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">
                        {item.fileName}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {item.mode === 'merge' ? '增量合并' : '全量重建'} ·{' '}
                        {item.parserBackend} · 读取 {item.rawRows} 行 / 合并重复{' '}
                        {item.mergedDuplicates} 条
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                      <div>{item.uniqueStoresAfter} 店</div>
                      <div>{formatTime(item.importedAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 bg-slate-50/80 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
