import { useEffect, useState } from 'react';
import {
  Database,
  FileSpreadsheet,
  FileUp,
  Menu,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import {
  BackendConnectionConfig,
  ColumnMapping,
  ManualLabel,
  MasterImportSummary,
  MasterStore,
  MatchBatch,
  MatchResultRow,
  ParserBackend,
} from './types/address';
import {
  autoDetectColumns,
  extractRecordsFromSheet,
  parseCsvText,
} from './utils/fileParser';
import {
  ingestMasterCsvRows,
  runBatchMatching,
  SAMPLE_MASTER_CSV,
  SAMPLE_QUERY_CSV,
} from './utils/addressEngine';
import { MasterRepoView } from './components/MasterRepoView';
import { MasterUploadDrawer } from './components/MasterUploadDrawer';
import { BatchUploadDrawer } from './components/BatchUploadDrawer';
import { BatchHistoryView } from './components/BatchHistoryView';
import { MatchResultsView } from './components/MatchResultsView';
import { ResultDetailDrawer } from './components/ResultDetailDrawer';
import { BackendConfigModal } from './components/BackendConfigModal';

type NavTab = 'master' | 'batches';

const STORAGE_KEYS = {
  stores: 'cleanshop_master_stores_v1',
  imports: 'cleanshop_master_imports_v1',
  batches: 'cleanshop_match_batches_v1',
  backend: 'cleanshop_backend_cfg_v1',
};

const DEFAULT_BACKEND_CONFIG: BackendConnectionConfig = {
  mode: 'local',
  baseUrl: 'http://127.0.0.1:8000',
  masterUploadPath: '/api/master/upload',
  masterQueryPath: '/api/master/stores',
  batchMatchPath: '/api/match/upload',
};

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Database }[] = [
  { id: 'master', label: '总库管理', icon: Database },
  { id: 'batches', label: '对比数据', icon: FileSpreadsheet },
];

function initStarterData(): {
  stores: MasterStore[];
  imports: MasterImportSummary[];
  batches: MatchBatch[];
} {
  try {
    const savedStores = window.localStorage.getItem(STORAGE_KEYS.stores);
    const savedImports = window.localStorage.getItem(STORAGE_KEYS.imports);
    const savedBatches = window.localStorage.getItem(STORAGE_KEYS.batches);
    if (savedStores) {
      const parsedStores = JSON.parse(savedStores) as MasterStore[];
      if (Array.isArray(parsedStores) && parsedStores.length > 0) {
        const normalizedBatches = savedBatches
          ? (JSON.parse(savedBatches) as MatchBatch[]).map((b) => ({
              ...b,
              status: b.status ?? 'completed',
            }))
          : [];
        return {
          stores: parsedStores,
          imports: savedImports
            ? (JSON.parse(savedImports) as MasterImportSummary[])
            : [],
          batches: normalizedBatches,
        };
      }
    }
  } catch {
    // Fallback to starter seed
  }

  const masterGrid = parseCsvText(SAMPLE_MASTER_CSV);
  const { records: masterRows } = extractRecordsFromSheet(
    { name: 'data.csv', rows: masterGrid },
    1
  );
  const { stores, summary } = ingestMasterCsvRows(
    [],
    masterRows,
    'rebuild',
    'structbert',
    'data.csv（内置演示总库）'
  );

  const queryGrid = parseCsvText(SAMPLE_QUERY_CSV);
  const { headers: qHeaders, records: qRows } = extractRecordsFromSheet(
    { name: '样例客户表', rows: queryGrid },
    1
  );
  const mapping = autoDetectColumns(qHeaders);
  const initialBatch = runBatchMatching(stores, qRows, qHeaders, mapping, {
    fileName: 'queries_样例外部客户表.csv',
    sheetName: '外部客户地址',
    headerRow: 1,
    parserBackend: 'structbert',
    useGps: true,
    threshold: 0.72,
  });

  return {
    stores,
    imports: [summary],
    batches: [initialBatch],
  };
}

function loadBackendConfig(): BackendConnectionConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.backend);
    if (raw) {
      return {
        ...DEFAULT_BACKEND_CONFIG,
        ...(JSON.parse(raw) as Partial<BackendConnectionConfig>),
      };
    }
  } catch {
    // Ignore
  }
  return DEFAULT_BACKEND_CONFIG;
}

export default function App() {
  const [starter] = useState(() => initStarterData());
  const [stores, setStores] = useState<MasterStore[]>(starter.stores);
  const [importHistory, setImportHistory] = useState<MasterImportSummary[]>(
    starter.imports
  );
  const [batches, setBatches] = useState<MatchBatch[]>(starter.batches);
  const [viewingBatchId, setViewingBatchId] = useState<string | null>(null);
  const [backendConfig, setBackendConfig] = useState<BackendConnectionConfig>(
    () => loadBackendConfig()
  );

  const [activeTab, setActiveTab] = useState<NavTab>('batches');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [masterUploadOpen, setMasterUploadOpen] = useState(false);
  const [batchUploadOpen, setBatchUploadOpen] = useState(false);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [backendModalOpen, setBackendModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.stores, JSON.stringify(stores));
      window.localStorage.setItem(
        STORAGE_KEYS.imports,
        JSON.stringify(importHistory.slice(0, 20))
      );
      window.localStorage.setItem(
        STORAGE_KEYS.batches,
        JSON.stringify(
          batches.filter((b) => b.status === 'completed').slice(0, 15)
        )
      );
    } catch {
      // Ignore storage quota exceeded
    }
  }, [stores, importHistory, batches]);

  const handleSaveBackendConfig = (next: BackendConnectionConfig) => {
    setBackendConfig(next);
    try {
      window.localStorage.setItem(STORAGE_KEYS.backend, JSON.stringify(next));
    } catch {
      // Ignore
    }
    showNotice(
      next.mode === 'remote'
        ? `已切换为自定义后端模式：${next.baseUrl}`
        : '已切换为前端内置比对引擎'
    );
  };

  const handleImportMasterRows = async (
    rows: Record<string, string>[],
    mode: 'merge' | 'rebuild',
    parserBackend: ParserBackend,
    fileName: string,
    rawFile?: File
  ): Promise<MasterImportSummary> => {
    if (backendConfig.mode === 'remote' && rawFile) {
      const formData = new FormData();
      formData.append('file', rawFile);
      formData.append('mode', mode);
      formData.append('parser_backend', parserBackend);

      const res = await fetch(
        `${backendConfig.baseUrl}${backendConfig.masterUploadPath}`,
        {
          method: 'POST',
          body: formData,
        }
      );
      if (!res.ok) {
        throw new Error(`后端总库接口返回错误 (HTTP ${res.status})`);
      }
      const data = await res.json();
      if (Array.isArray(data.stores)) {
        setStores(data.stores);
      }
      const summary: MasterImportSummary = data.summary ?? {
        id: `BUILD-${Date.now()}`,
        fileName,
        mode,
        parserBackend,
        rawRows: rows.length,
        uniqueStoresAfter: data.uniqueStoresAfter ?? stores.length,
        mergedDuplicates: data.mergedDuplicates ?? 0,
        importedAt: new Date().toISOString(),
      };
      setImportHistory((prev) => [summary, ...prev]);
      showNotice(`已推送至后端并更新总库（${fileName}）`);
      return summary;
    }

    const { stores: nextStores, summary } = ingestMasterCsvRows(
      stores,
      rows,
      mode,
      parserBackend,
      fileName
    );
    setStores(nextStores);
    setImportHistory((prev) => [summary, ...prev]);
    showNotice(
      `总库已更新：当前共 ${nextStores.length} 家唯一门店（合并重复 ${summary.mergedDuplicates} 条）`
    );
    return summary;
  };

  const handleSubmitMatchTask = async (params: {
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
  }) => {
    const taskId = `BATCH-${Date.now()}`;
    const pendingBatch: MatchBatch = {
      id: taskId,
      fileName: params.fileName,
      sheetName: params.sheetName,
      headerRow: params.headerRow,
      createdAt: new Date().toISOString(),
      status: 'processing',
      progress: 18,
      statusMessage: '正在标准化并结构化地址...',
      parserBackend: params.parserBackend,
      useGps: params.useGps,
      threshold: params.threshold,
      totalRows: params.rawRows.length,
      yesCount: 0,
      noCount: 0,
      unmatchedCount: 0,
      conflictCount: 0,
      nearThresholdCount: 0,
      originalHeaders: params.originalHeaders,
      results: [],
    };

    // Switch immediately to 对比数据 list so user sees the newly queued task
    setActiveTab('batches');
    setViewingBatchId(null);
    setBatches((prev) => [pendingBatch, ...prev]);
    showNotice(`已提交「${params.fileName}」进入比对队列，处理完成后可点击查看结果`);

    if (backendConfig.mode === 'remote' && params.rawFile) {
      try {
        const formData = new FormData();
        formData.append('file', params.rawFile);
        formData.append('sheet', params.sheetName);
        formData.append('header_row', String(params.headerRow));
        formData.append('parser_backend', params.parserBackend);
        formData.append('use_gps', String(params.useGps));
        formData.append('threshold', String(params.threshold));
        formData.append('mapping', JSON.stringify(params.mapping));

        const res = await fetch(
          `${backendConfig.baseUrl}${backendConfig.batchMatchPath}`,
          {
            method: 'POST',
            body: formData,
          }
        );
        if (!res.ok) {
          throw new Error(`后端比对接口返回错误 (HTTP ${res.status})`);
        }
        const remoteBatch = (await res.json()) as MatchBatch;
        setBatches((prev) =>
          prev.map((b) =>
            b.id === taskId
              ? { ...remoteBatch, id: taskId, status: 'completed', progress: 100 }
              : b
          )
        );
        showNotice(`「${params.fileName}」后端比对已完成，点击即可查看结果`);
      } catch (err) {
        const message = err instanceof Error ? err.message : '后端请求失败';
        setBatches((prev) =>
          prev.map((b) =>
            b.id === taskId
              ? { ...b, status: 'failed', statusMessage: message }
              : b
          )
        );
        showNotice(`「${params.fileName}」比对失败：${message}`);
      }
      return;
    }

    // Local preview mode: run staged async progression mirroring real backend delay
    window.setTimeout(() => {
      setBatches((prev) =>
        prev.map((b) =>
          b.id === taskId
            ? { ...b, progress: 58, statusMessage: '正在执行 TopK 召回与硬规则校验...' }
            : b
        )
      );
    }, 600);

    window.setTimeout(() => {
      const completed = runBatchMatching(
        stores,
        params.rawRows,
        params.originalHeaders,
        params.mapping,
        {
          fileName: params.fileName,
          sheetName: params.sheetName,
          headerRow: params.headerRow,
          parserBackend: params.parserBackend,
          useGps: params.useGps,
          threshold: params.threshold,
        }
      );
      setBatches((prev) =>
        prev.map((b) => (b.id === taskId ? { ...completed, id: taskId } : b))
      );
      showNotice(
        `「${params.fileName}」比对已完成：判「是」${completed.yesCount} 条，规则冲突 ${completed.conflictCount} 条`
      );
    }, 1450);
  };

  const handleSaveLabel = (
    rowId: string,
    label: ManualLabel,
    note: string
  ) => {
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== viewingBatchId) return b;
        return {
          ...b,
          results: b.results.map((r) =>
            r.rowId === rowId
              ? { ...r, manualLabel: label, manualNote: note }
              : r
          ),
        };
      })
    );
    showNotice(
      label === null
        ? '已清除人工复核标注'
        : `已标注为：${label === 1 ? '同一门店 (1)' : '非同一门店 (0)'}`
    );
  };

  const handleDeleteBatch = (batchId: string) => {
    setBatches((prev) => prev.filter((b) => b.id !== batchId));
    if (viewingBatchId === batchId) {
      setViewingBatchId(null);
    }
    showNotice('已删除该条对比任务');
  };

  const viewingBatch =
    viewingBatchId
      ? batches.find((b) => b.id === viewingBatchId && b.status === 'completed') ?? null
      : null;

  const selectedRow: MatchResultRow | null =
    viewingBatch?.results.find((r) => r.rowId === selectedRowId) ?? null;

  const processingCount = batches.filter((b) => b.status === 'processing').length;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex">
      {/* Desktop Sidebar (248px) — Strictly 2 Navigation Items */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-5">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="24" height="24" rx="6" fill="#0F766E" />
            <path
              d="M7 9H17M7 13H13M7 17H11M15.5 14.5L17.5 16.5L20 13"
              stroke="white"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            CleanShop 比对台
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'batches') setViewingBatchId(null);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'master' && (
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {stores.length}
                  </span>
                )}
                {item.id === 'batches' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      processingCount > 0
                        ? 'font-semibold text-teal-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {processingCount > 0 ? `${processingCount} 处理中` : batches.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Backend Connection Utility Footer */}
        <div className="border-t border-slate-200 p-4">
          <button
            type="button"
            onClick={() => setBackendModalOpen(true)}
            className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs hover:bg-slate-100 transition-colors"
          >
            <div className="min-w-0">
              <div className="font-medium text-slate-800 truncate">
                {backendConfig.mode === 'remote' ? '已配置自定义后端' : '本地前端比对模式'}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                {backendConfig.mode === 'remote'
                  ? backendConfig.baseUrl
                  : '点击对接 webui.py'}
              </div>
            </div>
            <Settings className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-slate-200 bg-white">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
              <span className="text-[15px] font-semibold text-slate-900">
                CleanShop 比对台
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭菜单"
                className="p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id === 'batches') setViewingBatchId(null);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setBackendModalOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>后端接口配置</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb Left — Primary Workflow Actions Right */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 whitespace-nowrap">门店地址匹配</span>
              <span className="text-slate-300">/</span>
              {activeTab === 'master' ? (
                <span className="font-medium text-slate-900 whitespace-nowrap">
                  总库管理
                </span>
              ) : viewingBatch ? (
                <>
                  <button
                    type="button"
                    onClick={() => setViewingBatchId(null)}
                    className="text-slate-500 hover:text-teal-700 whitespace-nowrap"
                  >
                    对比数据
                  </button>
                  <span className="text-slate-300">/</span>
                  <span className="font-medium text-slate-900 truncate">
                    {viewingBatch.fileName}
                  </span>
                </>
              ) : (
                <span className="font-medium text-slate-900 whitespace-nowrap">
                  对比数据
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setMasterUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>更新总库 CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setBatchUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>上传表比对</span>
            </button>
          </div>
        </header>

        {/* Action Feedback Banner */}
        {notice && (
          <div className="border-b border-teal-200 bg-teal-50/90 px-4 py-2 text-xs font-medium text-teal-900 lg:px-8">
            {notice}
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1380px]">
            {activeTab === 'master' && (
              <MasterRepoView
                stores={stores}
                importHistory={importHistory}
                onOpenUploadDrawer={() => setMasterUploadOpen(true)}
              />
            )}

            {activeTab === 'batches' && !viewingBatch && (
              <BatchHistoryView
                batches={batches}
                onOpenBatch={(id) => setViewingBatchId(id)}
                onDeleteBatch={handleDeleteBatch}
                onOpenUploadDrawer={() => setBatchUploadOpen(true)}
              />
            )}

            {activeTab === 'batches' && viewingBatch && (
              <MatchResultsView
                batch={viewingBatch}
                onSelectRow={(row) => setSelectedRowId(row.rowId)}
                onBackToList={() => setViewingBatchId(null)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Master CSV Update Slide-Over Drawer */}
      <MasterUploadDrawer
        open={masterUploadOpen}
        importHistory={importHistory}
        onClose={() => setMasterUploadOpen(false)}
        onImportMasterRows={handleImportMasterRows}
      />

      {/* External Table Upload & Match Slide-Over Drawer */}
      <BatchUploadDrawer
        key={batchUploadOpen ? 'open' : 'closed'}
        open={batchUploadOpen}
        masterCount={stores.length}
        onClose={() => setBatchUploadOpen(false)}
        onSubmitMatchTask={handleSubmitMatchTask}
      />

      {/* Row Detail Diff & Audit Drawer */}
      <ResultDetailDrawer
        key={selectedRow?.rowId ?? 'closed'}
        row={selectedRow}
        threshold={viewingBatch?.threshold ?? 0.72}
        onClose={() => setSelectedRowId(null)}
        onSaveLabel={handleSaveLabel}
      />

      {/* Backend API Connection Modal */}
      <BackendConfigModal
        key={backendModalOpen ? 'open' : 'closed'}
        open={backendModalOpen}
        config={backendConfig}
        onClose={() => setBackendModalOpen(false)}
        onSave={handleSaveBackendConfig}
      />
    </div>
  );
}
