import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, Play, X } from 'lucide-react';
import {
  ColumnMapping,
  ParsedWorkbook,
  ParserBackend,
} from '../types/address';
import {
  autoDetectColumns,
  extractRecordsFromSheet,
  parseCsvText,
  parseUploadedTableFile,
} from '../utils/fileParser';
import { SAMPLE_QUERY_CSV } from '../utils/addressEngine';

interface BatchUploadDrawerProps {
  open: boolean;
  masterCount: number;
  onClose: () => void;
  onSubmitMatchTask: (params: {
    fileName: string;
    sheetName: string;
    headerRow: number;
    originalHeaders: string[];
    rawRows: Record<string, string>[];
    mapping: ColumnMapping;
    parserBackend: ParserBackend;
    useGps: boolean;
    threshold: number;
    rawFile?: File;
  }) => Promise<void>;
}

export function BatchUploadDrawer({
  open,
  masterCount,
  onClose,
  onSubmitMatchTask,
}: BatchUploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [rawFile, setRawFile] = useState<File | undefined>(undefined);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerRow, setHeaderRow] = useState(1);
  const [mapping, setMapping] = useState<ColumnMapping>({
    addressCol: '',
    nameCol: '',
    provCol: '',
    cityCol: '',
    districtCol: '',
    lonCol: '',
    latCol: '',
  });
  const [parserBackend, setParserBackend] = useState<ParserBackend>('structbert');
  const [useGps, setUseGps] = useState(true);
  const [threshold, setThreshold] = useState(0.72);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeSheet = workbook?.sheets[sheetIdx] ?? null;

  const extracted = useMemo(() => {
    if (!activeSheet) return { headers: [], records: [] };
    return extractRecordsFromSheet(activeSheet, headerRow);
  }, [activeSheet, headerRow]);

  if (!open) return null;

  const applyWorkbook = (wb: ParsedWorkbook, fileObj?: File) => {
    setWorkbook(wb);
    setRawFile(fileObj);
    setSheetIdx(0);
    setHeaderRow(1);
    setParseError(null);
    const firstSheet = wb.sheets[0];
    if (firstSheet) {
      const { headers } = extractRecordsFromSheet(firstSheet, 1);
      const detected = autoDetectColumns(headers);
      setMapping(detected);
      setUseGps(Boolean(detected.lonCol && detected.latCol));
    }
  };

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    try {
      const wb = await parseUploadedTableFile(file);
      applyWorkbook(wb, file);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '文件解析失败');
    }
  };

  const handleSheetOrHeaderChange = (nextSheetIdx: number, nextHeaderRow: number) => {
    setSheetIdx(nextSheetIdx);
    setHeaderRow(nextHeaderRow);
    const targetSheet = workbook?.sheets[nextSheetIdx];
    if (targetSheet) {
      const { headers } = extractRecordsFromSheet(targetSheet, nextHeaderRow);
      const detected = autoDetectColumns(headers);
      setMapping(detected);
    }
  };

  const loadSampleExternalTable = () => {
    const rows = parseCsvText(SAMPLE_QUERY_CSV);
    applyWorkbook(
      {
        fileName: `外部客户地址表_${new Date().toISOString().slice(5, 10)}.csv`,
        sheets: [{ name: '外部客户地址', rows }],
      },
      undefined
    );
  };

  const downloadSampleQueryCsv = () => {
    const blob = new Blob([`\uFEFF${SAMPLE_QUERY_CSV}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '外部待比对表模板.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    if (!workbook || !activeSheet) return;
    if (!mapping.addressCol) {
      setParseError('请至少指定「地址列」后再提交比对');
      return;
    }
    if (extracted.records.length === 0) {
      setParseError('当前工作表及表头行下没有可比对的数据行');
      return;
    }
    setParseError(null);
    setSubmitting(true);
    try {
      await onSubmitMatchTask({
        fileName: workbook.fileName,
        sheetName: activeSheet.name,
        headerRow,
        originalHeaders: extracted.headers,
        rawRows: extracted.records,
        mapping,
        parserBackend,
        useGps,
        threshold,
        rawFile,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const previewRows = extracted.records.slice(0, 3);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="上传外部表发起比对"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              上传外部表发起地址比对
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              提交后将在「对比数据」列表中异步执行（对比当前总库{' '}
              <span className="font-mono tabular-nums">{masterCount.toLocaleString()}</span>{' '}
              家门店），完成后即可点入查看结果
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
          {/* Quick sample / template actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              01. 选择待比对文件（.xlsx / .csv）
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={downloadSampleQueryCsv}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <Download className="h-3.5 w-3.5" />
                <span>下载模板</span>
              </button>
              <button
                type="button"
                onClick={loadSampleExternalTable}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>载入样例表（12条）</span>
              </button>
            </div>
          </div>

          {/* Dropzone */}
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
              if (file) handleFileSelected(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border border-dashed px-5 py-6 text-center transition-colors ${
              dragActive
                ? 'border-teal-600 bg-teal-50/50'
                : 'border-slate-300 bg-slate-50/60 hover:border-teal-600/70 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
                e.target.value = '';
              }}
            />
            <FileUp className="mx-auto h-6 w-6 text-teal-700" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              {workbook
                ? `已选择：${workbook.fileName}（点击重新选择）`
                : '拖拽外部客户 Excel (.xlsx) 或 CSV 文件到此处，或点击浏览'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              支持多工作表切换与自定义表头行号，原表全部列在结果中完整保留
            </p>
          </div>

          {parseError && (
            <p className="text-xs font-medium text-red-700">{parseError}</p>
          )}

          {/* Sheet, Column Mapping & Parameters */}
          {workbook && activeSheet && (
            <>
              <div className="space-y-4 border-t border-slate-200 pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    02. 工作表与字段映射
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {extracted.headers.length} 列 · {extracted.records.length} 条记录
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      工作表（--sheet）
                    </label>
                    <select
                      value={sheetIdx}
                      onChange={(e) =>
                        handleSheetOrHeaderChange(Number(e.target.value), headerRow)
                      }
                      className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    >
                      {workbook.sheets.map((s, idx) => (
                        <option key={s.name} value={idx}>
                          {s.name} ({s.rows.length} 行)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      表头行号（--header-row）
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, activeSheet.rows.length)}
                      value={headerRow}
                      onChange={(e) =>
                        handleSheetOrHeaderChange(
                          sheetIdx,
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      }
                      className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {(
                    [
                      { key: 'addressCol', label: '地址列（必选）', required: true },
                      { key: 'nameCol', label: '门店名称列', required: false },
                      { key: 'provCol', label: '省份列', required: false },
                      { key: 'cityCol', label: '城市列', required: false },
                      { key: 'districtCol', label: '区县列', required: false },
                      { key: 'lonCol', label: '经度列(GCJ02)', required: false },
                      { key: 'latCol', label: '纬度列(GCJ02)', required: false },
                    ] as const
                  ).map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs font-medium text-slate-700">
                        {field.label}
                      </label>
                      <select
                        value={mapping[field.key]}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className={`mt-1 w-full rounded-md border px-2 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none ${
                          field.required && !mapping[field.key]
                            ? 'border-red-300 bg-red-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <option value="">-- 不映射 --</option>
                        {extracted.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preview top 3 rows */}
              {previewRows.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-4">
                  <span className="text-xs font-semibold text-slate-900">
                    数据抽样预览（前 {previewRows.length} 行）
                  </span>
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          {extracted.headers.slice(0, 6).map((h) => (
                            <th key={h} className="px-2.5 py-2 whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewRows.map((r, idx) => (
                          <tr key={idx}>
                            {extracted.headers.slice(0, 6).map((h) => (
                              <td
                                key={h}
                                className="max-w-[160px] truncate px-2.5 py-1.5 text-slate-700"
                              >
                                {r[h] || '--'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Parameters */}
              <div className="space-y-4 border-t border-slate-200 pt-5">
                <span className="block text-xs font-semibold text-slate-900">
                  03. 比对参数
                </span>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      查询侧解析引擎（--parser-backend）
                    </label>
                    <select
                      value={parserBackend}
                      onChange={(e) =>
                        setParserBackend(e.target.value as ParserBackend)
                      }
                      className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
                    >
                      <option value="structbert">StructBERT（推荐，快速）</option>
                      <option value="none">None（仅标量与向量）</option>
                      <option value="qwen3">Qwen3-4B（逐条解析，较慢）</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="drawer-threshold" className="font-medium text-slate-700">
                        同址判定阈值
                      </label>
                      <span className="font-mono font-semibold text-teal-700 tabular-nums">
                        {threshold.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="drawer-threshold"
                      type="range"
                      min={0.5}
                      max={0.95}
                      step={0.01}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      className="mt-2.5 w-full accent-teal-700"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={useGps}
                    onChange={(e) => setUseGps(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span className="text-xs leading-relaxed text-slate-700">
                    启用 GPS 距离重排与 &gt;2km 硬规则否决（--use-gps，库内为高德 GCJ02 坐标）
                  </span>
                </label>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={
              submitting ||
              !workbook ||
              !mapping.addressCol ||
              extracted.records.length === 0
            }
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {submitting
                ? '提交中...'
                : extracted.records.length > 0
                  ? `提交比对任务（${extracted.records.length} 条）`
                  : '提交比对任务'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
