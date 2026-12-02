import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  GitCompareArrows,
  Menu,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  CleaningRecord,
  CleaningWorkspaceState,
  RemediationStatus,
  ShiftName,
  SyncConfig,
  ZoneId,
} from './types/cleaning';
import {
  buildInitialWorkspaceState,
  evaluateRecordScore,
  executeSyncPass,
  importCsvIntoState,
} from './utils/cleaningEngine';
import { ZONE_MAP } from './types/cleaning';
import { formatTimeOnly } from './utils/analytics';
import { OverviewView } from './components/OverviewView';
import { CompareView } from './components/CompareView';
import { RecordsView } from './components/RecordsView';
import { SyncCenterView } from './components/SyncCenterView';
import { ReportView } from './components/ReportView';
import { RecordDetailDrawer } from './components/RecordDetailDrawer';
import { NewRecordModal } from './components/NewRecordModal';

type NavTab = 'overview' | 'compare' | 'records' | 'sync' | 'report';

const LOCAL_STORAGE_KEY = 'jingxu_cleaning_workspace_v1';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'overview', label: '合规总览', icon: BarChart3 },
  { id: 'compare', label: '门店比对', icon: GitCompareArrows },
  { id: 'records', label: '清洁记录', icon: ClipboardList },
  { id: 'sync', label: '同步中心', icon: RefreshCw },
  { id: 'report', label: '对比报表', icon: FileSpreadsheet },
];

function loadLocalWorkspace(): CleaningWorkspaceState {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CleaningWorkspaceState;
      if (Array.isArray(parsed.stores) && Array.isArray(parsed.records)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  const initial = buildInitialWorkspaceState();
  saveLocalWorkspace(initial);
  return initial;
}

function saveLocalWorkspace(state: CleaningWorkspaceState): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota error
  }
}

export default function App() {
  const [workspace, setWorkspace] = useState<CleaningWorkspaceState | null>(null);
  const [localMode, setLocalMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);

  const [compareStoreIds, setCompareStoreIds] = useState<string[]>([
    'st-sh01',
    'st-bj01',
    'st-sz01',
    'st-bj02',
  ]);
  const [recordsInitialStore, setRecordsInitialStore] = useState<string>('all');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [newRecordModalOpen, setNewRecordModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((curr) => (curr === message ? null : curr));
    }, 3600);
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error('STATIC_FALLBACK');
      }
      const data = (await res.json()) as CleaningWorkspaceState;
      setWorkspace(data);
      setLocalMode(false);
      setLoadError(null);
    } catch {
      // Static deployment (e.g. Vercel): run full client-side persisted engine
      const localState = loadLocalWorkspace();
      setWorkspace(localState);
      setLocalMode(true);
      setSseConnected(true);
      setLoadError(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  // Subscribe to real-time SSE auto-sync stream when backed by Express server
  useEffect(() => {
    if (localMode || loading) return;
    const es = new EventSource('/api/sync/stream');
    es.addEventListener('connected', () => {
      setSseConnected(true);
    });
    es.addEventListener('state_updated', (ev) => {
      try {
        const nextState = JSON.parse(ev.data) as CleaningWorkspaceState;
        setWorkspace(nextState);
      } catch {
        // Ignore malformed frame
      }
    });
    es.onerror = () => {
      setSseConnected(false);
    };
    return () => {
      es.close();
    };
  }, [localMode, loading]);

  // Browser-side auto-sync scheduler when running in static deployment mode
  useEffect(() => {
    if (!localMode || !workspace?.syncConfig.autoSyncEnabled) return;
    const intervalMs = workspace.syncConfig.intervalSeconds * 1000;
    const timer = window.setInterval(() => {
      setWorkspace((curr) => {
        if (!curr) return curr;
        const { nextState } = executeSyncPass(curr, 'auto_scheduler');
        saveLocalWorkspace(nextState);
        return nextState;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [localMode, workspace?.syncConfig.autoSyncEnabled, workspace?.syncConfig.intervalSeconds]);

  const handleSyncAll = async () => {
    setIsSyncing(true);
    try {
      if (localMode && workspace) {
        const { nextState, log } = executeSyncPass(workspace, 'manual_all');
        saveLocalWorkspace(nextState);
        setWorkspace(nextState);
        showNotice(`同步完成：新增 ${log.newRecords} 条门店清洁记录`);
        return;
      }
      const res = await fetch('/api/sync/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('同步失败');
      const data = await res.json();
      setWorkspace(data.state);
      showNotice(`同步完成：新增 ${data.log.newRecords} 条门店清洁记录`);
    } catch {
      showNotice('同步请求失败，请稍后重试');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncStore = async (storeId: string) => {
    if (localMode && workspace) {
      const { nextState, log } = executeSyncPass(workspace, 'manual_store', storeId);
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      showNotice(log.summary);
      return;
    }
    const res = await fetch('/api/sync/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId }),
    });
    if (!res.ok) throw new Error('单店同步失败');
    const data = await res.json();
    setWorkspace(data.state);
    showNotice(data.log.summary);
  };

  const handleUpdateConfig = async (partial: Partial<SyncConfig>) => {
    if (localMode && workspace) {
      const nextState: CleaningWorkspaceState = {
        ...workspace,
        syncConfig: { ...workspace.syncConfig, ...partial },
      };
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      showNotice('同步策略与合规基准已更新');
      return;
    }
    const res = await fetch('/api/sync/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partial),
    });
    if (!res.ok) throw new Error('更新同步配置失败');
    const data = await res.json();
    setWorkspace(data.state);
    showNotice('同步策略与合规基准已更新');
  };

  const handleCreateRecord = async (payload: {
    storeId: string;
    zoneId: ZoneId;
    shift: ShiftName;
    inspector: string;
    durationMinutes: number;
    onTime: boolean;
    reviewNote: string;
    checklist: { id: string; passed: boolean; note?: string }[];
  }) => {
    if (localMode && workspace) {
      const zone = ZONE_MAP[payload.zoneId];
      const checklist = zone.checklistTemplates.map((tpl) => {
        const matched = payload.checklist.find((item) => item.id === tpl.id);
        return {
          id: tpl.id,
          label: tpl.label,
          passed: matched ? matched.passed : true,
          critical: tpl.critical,
          note: matched?.note,
        };
      });
      const { score, status } = evaluateRecordScore(
        payload.zoneId,
        checklist,
        workspace.syncConfig.complianceThreshold
      );
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const record: CleaningRecord = {
        id: `CLN-${yyyy}${mm}${dd}-${Math.floor(1000 + Math.random() * 8999)}`,
        storeId: payload.storeId,
        zoneId: payload.zoneId,
        shift: payload.shift,
        inspector: payload.inspector,
        score,
        status,
        onTime: payload.onTime,
        durationMinutes: payload.durationMinutes,
        checklist,
        source: 'manual',
        recordedAt: now.toISOString(),
        syncedAt: now.toISOString(),
        reviewed: status === 'compliant',
        reviewNote: payload.reviewNote || undefined,
        remediationStatus: status === 'non_compliant' ? 'pending' : 'none',
      };
      const nextState: CleaningWorkspaceState = {
        ...workspace,
        stores: workspace.stores.map((s) =>
          s.id === payload.storeId
            ? { ...s, lastSyncAt: now.toISOString(), terminalStatus: 'connected' }
            : s
        ),
        records: [record, ...workspace.records].slice(0, 600),
      };
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      showNotice(`已录入记录 ${record.id}（${record.score}分）`);
      return;
    }

    const res = await fetch('/api/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '提交记录失败');
    }
    setWorkspace(data.state);
    showNotice(`已录入记录 ${data.record.id}（${data.record.score}分）`);
  };

  const handleUpdateRecord = async (
    id: string,
    patch: {
      reviewed?: boolean;
      remediationStatus?: RemediationStatus;
      reviewNote?: string;
    }
  ) => {
    if (localMode && workspace) {
      const nextState: CleaningWorkspaceState = {
        ...workspace,
        records: workspace.records.map((r) =>
          r.id === id
            ? {
                ...r,
                reviewed:
                  patch.remediationStatus === 'resolved'
                    ? true
                    : patch.reviewed ?? r.reviewed,
                remediationStatus: patch.remediationStatus ?? r.remediationStatus,
                reviewNote:
                  patch.reviewNote !== undefined ? patch.reviewNote : r.reviewNote,
              }
            : r
        ),
      };
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      showNotice('核查与整改状态已更新');
      return;
    }

    const res = await fetch(`/api/records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error('更新记录失败');
    const data = await res.json();
    setWorkspace(data.state);
    showNotice('核查与整改状态已更新');
  };

  const handleDeleteRecord = async (id: string) => {
    if (localMode && workspace) {
      const nextState: CleaningWorkspaceState = {
        ...workspace,
        records: workspace.records.filter((r) => r.id !== id),
      };
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      setSelectedRecordId(null);
      showNotice('已删除该条清洁记录');
      return;
    }

    const res = await fetch(`/api/records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('删除记录失败');
    const data = await res.json();
    setWorkspace(data.state);
    setSelectedRecordId(null);
    showNotice('已删除该条清洁记录');
  };

  const handleImportCsv = async (csvText: string) => {
    if (localMode && workspace) {
      const { nextState, importedCount, skipped } = importCsvIntoState(
        workspace,
        csvText
      );
      saveLocalWorkspace(nextState);
      setWorkspace(nextState);
      showNotice(`批量导入成功：新增 ${importedCount} 条记录`);
      return { importedCount, skipped };
    }

    const res = await fetch('/api/import/csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'CSV 导入失败');
    }
    setWorkspace(data.state);
    showNotice(`批量导入成功：新增 ${data.importedCount} 条记录`);
    return { importedCount: data.importedCount, skipped: data.skipped };
  };

  const handleInspectStore = (storeId: string) => {
    setRecordsInitialStore(storeId);
    setActiveTab('records');
  };

  const handleCompareWithStore = (storeId: string) => {
    setCompareStoreIds((prev) => {
      if (prev.includes(storeId)) return prev;
      return [storeId, ...prev.slice(0, 3)];
    });
    setActiveTab('compare');
  };

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? '合规总览';

  const selectedRecord: CleaningRecord | null =
    workspace?.records.find((r) => r.id === selectedRecordId) ?? null;

  const selectedRecordStore = selectedRecord
    ? workspace?.stores.find((s) => s.id === selectedRecord.storeId)
    : undefined;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex">
      {/* Desktop Left Sidebar (252px) */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        {/* Single-element Brand Zone */}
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
              d="M7 12.5L10.3 15.8L17.2 8.8"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            净序合规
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
                  if (item.id === 'records') setRecordsInitialStore('all');
                  setActiveTab(item.id);
                }}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quiet Sidebar Sync Summary Footer */}
        {workspace && (
          <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">
                {workspace.syncConfig.autoSyncEnabled ? '自动同步已开启' : '自动同步已暂停'}
              </span>
              <span className="font-mono tabular-nums text-slate-400">
                {workspace.syncConfig.intervalSeconds}s
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
              上次更新 {formatTimeOnly(workspace.syncConfig.lastSyncAt)}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
              <span className="text-[15px] font-semibold text-slate-900">
                净序合规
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
                      if (item.id === 'records') setRecordsInitialStore('all');
                      setActiveTab(item.id);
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
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb left — Primary Actions right */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航菜单"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 whitespace-nowrap">门店清洁比对</span>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900 whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={isSyncing || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{isSyncing ? '同步中' : '立即同步'}</span>
            </button>

            <button
              type="button"
              onClick={() => setNewRecordModalOpen(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>录入记录</span>
            </button>
          </div>
        </header>

        {/* Transient Action Feedback */}
        {notice && (
          <div className="no-print border-b border-teal-200 bg-teal-50/90 px-4 py-2 text-xs font-medium text-teal-900 lg:px-8">
            {notice}
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1360px]">
            {loading ? (
              <div className="space-y-5">
                <div className="h-24 rounded-lg border border-slate-200 bg-white animate-pulse" />
                <div className="h-72 rounded-lg border border-slate-200 bg-white animate-pulse" />
                <div className="h-64 rounded-lg border border-slate-200 bg-white animate-pulse" />
              </div>
            ) : loadError || !workspace ? (
              <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
                <p className="text-sm font-medium text-slate-900">
                  {loadError || '无法连接至同步服务'}
                </p>
                <button
                  type="button"
                  onClick={fetchInitialState}
                  className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
                >
                  重新加载
                </button>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <OverviewView
                    stores={workspace.stores}
                    records={workspace.records}
                    threshold={workspace.syncConfig.complianceThreshold}
                    lastSyncAt={workspace.syncConfig.lastSyncAt}
                    onInspectStore={handleInspectStore}
                    onCompareWithStore={handleCompareWithStore}
                  />
                )}

                {activeTab === 'compare' && (
                  <CompareView
                    stores={workspace.stores}
                    records={workspace.records}
                    threshold={workspace.syncConfig.complianceThreshold}
                    selectedStoreIds={compareStoreIds}
                    onChangeSelectedStoreIds={setCompareStoreIds}
                    onInspectStore={handleInspectStore}
                  />
                )}

                {activeTab === 'records' && (
                  <RecordsView
                    key={recordsInitialStore}
                    stores={workspace.stores}
                    records={workspace.records}
                    initialStoreFilter={recordsInitialStore}
                    onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                    onOpenNewRecord={() => setNewRecordModalOpen(true)}
                  />
                )}

                {activeTab === 'sync' && (
                  <SyncCenterView
                    stores={workspace.stores}
                    records={workspace.records}
                    syncLogs={workspace.syncLogs}
                    syncConfig={workspace.syncConfig}
                    isSyncing={isSyncing}
                    sseConnected={sseConnected}
                    onSyncAll={handleSyncAll}
                    onSyncStore={handleSyncStore}
                    onUpdateConfig={handleUpdateConfig}
                    onImportCsv={handleImportCsv}
                  />
                )}

                {activeTab === 'report' && (
                  <ReportView
                    stores={workspace.stores}
                    records={workspace.records}
                    threshold={workspace.syncConfig.complianceThreshold}
                    onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Record Inspection & Remediation Drawer */}
      <RecordDetailDrawer
        key={selectedRecord?.id ?? 'closed'}
        record={selectedRecord}
        store={selectedRecordStore}
        onClose={() => setSelectedRecordId(null)}
        onUpdateRecord={handleUpdateRecord}
        onDeleteRecord={handleDeleteRecord}
      />

      {/* Manual Record Entry Modal */}
      {workspace && (
        <NewRecordModal
          open={newRecordModalOpen}
          stores={workspace.stores}
          threshold={workspace.syncConfig.complianceThreshold}
          onClose={() => setNewRecordModalOpen(false)}
          onSubmit={handleCreateRecord}
        />
      )}
    </div>
  );
}
