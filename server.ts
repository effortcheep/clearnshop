import express, { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  ChecklistItemResult,
  CleaningRecord,
  CleaningWorkspaceState,
  ComplianceStatus,
  RecordSource,
  SHIFTS,
  ShiftName,
  StoreInfo,
  SyncConfig,
  SyncLogEntry,
  ZONE_DEFINITIONS,
  ZONE_MAP,
  ZoneId,
} from './src/types/cleaning.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'cleaning-records.json');

if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid storage path configuration');
}

const VALID_ZONE_IDS = new Set<string>(ZONE_DEFINITIONS.map((z) => z.id));
const VALID_SHIFTS = new Set<string>(SHIFTS);
const VALID_INTERVALS = new Set<number>([15, 30, 60, 300]);

const STORE_PROFILES: {
  store: Omit<StoreInfo, 'lastSyncAt'>;
  baseQuality: number;
  weakZone?: ZoneId;
  inspectors: string[];
}[] = [
  {
    store: {
      id: 'st-sh01',
      code: 'SH-001',
      name: '上海静安旗舰店',
      region: '华东区',
      city: '上海',
      manager: '周明轩',
      terminalId: 'POS-SH01-A',
      channel: 'POS巡检终端',
      terminalStatus: 'connected',
      targetScore: 95,
    },
    baseQuality: 0.96,
    inspectors: ['王佳宁', '张思远', '陈雨桐'],
  },
  {
    store: {
      id: 'st-sh02',
      code: 'SH-002',
      name: '上海陆家嘴中心店',
      region: '华东区',
      city: '上海',
      manager: '林嘉怡',
      terminalId: 'POS-SH02-B',
      channel: 'POS巡检终端',
      terminalStatus: 'connected',
      targetScore: 95,
    },
    baseQuality: 0.93,
    weakZone: 'cold_chain',
    inspectors: ['刘晨曦', '孙志强', '徐梦瑶'],
  },
  {
    store: {
      id: 'st-hz01',
      code: 'HZ-001',
      name: '杭州西湖银泰店',
      region: '华东区',
      city: '杭州',
      manager: '陈志远',
      terminalId: 'WECOM-HZ01',
      channel: '企业微信表单',
      terminalStatus: 'connected',
      targetScore: 92,
    },
    baseQuality: 0.91,
    weakZone: 'drainage',
    inspectors: ['沈俊杰', '叶青青', '顾浩然'],
  },
  {
    store: {
      id: 'st-sz01',
      code: 'SZ-001',
      name: '深圳南山科技园店',
      region: '华南区',
      city: '深圳',
      manager: '何婉婷',
      terminalId: 'IOT-SZ01-GW',
      channel: 'IoT传感网关',
      terminalStatus: 'delayed',
      targetScore: 92,
    },
    baseQuality: 0.81,
    weakZone: 'drainage',
    inspectors: ['黄子豪', '邓雅琪', '罗志伟'],
  },
  {
    store: {
      id: 'st-sz02',
      code: 'SZ-002',
      name: '深圳福田卓悦中心店',
      region: '华南区',
      city: '深圳',
      manager: '吴建辉',
      terminalId: 'POS-SZ02-A',
      channel: 'POS巡检终端',
      terminalStatus: 'connected',
      targetScore: 93,
    },
    baseQuality: 0.9,
    weakZone: 'utensil_sanitation',
    inspectors: ['谢明月', '蔡文博', '彭嘉诚'],
  },
  {
    store: {
      id: 'st-gz01',
      code: 'GZ-001',
      name: '广州天河太古汇店',
      region: '华南区',
      city: '广州',
      manager: '梁晓晴',
      terminalId: 'WECOM-GZ01',
      channel: '企业微信表单',
      terminalStatus: 'connected',
      targetScore: 93,
    },
    baseQuality: 0.87,
    weakZone: 'kitchen_prep',
    inspectors: ['黎俊锋', '麦思敏', '谭家豪'],
  },
  {
    store: {
      id: 'st-bj01',
      code: 'BJ-001',
      name: '北京国贸三期店',
      region: '华北区',
      city: '北京',
      manager: '赵子昂',
      terminalId: 'IOT-BJ01-GW',
      channel: 'IoT传感网关',
      terminalStatus: 'connected',
      targetScore: 95,
    },
    baseQuality: 0.95,
    inspectors: ['高宇航', '杨雪莹', '韩明哲'],
  },
  {
    store: {
      id: 'st-bj02',
      code: 'BJ-002',
      name: '北京三里屯太古里店',
      region: '华北区',
      city: '北京',
      manager: '孙语桐',
      terminalId: 'POS-BJ02-C',
      channel: 'POS巡检终端',
      terminalStatus: 'connected',
      targetScore: 92,
    },
    baseQuality: 0.84,
    weakZone: 'cold_chain',
    inspectors: ['马跃进', '冯晓琳', '郑凯文'],
  },
];

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function evaluateRecordScore(
  zoneId: ZoneId,
  checklist: ChecklistItemResult[],
  threshold = 90
): { score: number; status: ComplianceStatus } {
  const zone = ZONE_MAP[zoneId];
  let totalWeight = 0;
  let earnedWeight = 0;
  let criticalFailed = false;

  for (const tpl of zone.checklistTemplates) {
    totalWeight += tpl.weight;
    const found = checklist.find((c) => c.id === tpl.id);
    if (found?.passed) {
      earnedWeight += tpl.weight;
    } else if (tpl.critical) {
      criticalFailed = true;
    }
  }

  const rawScore = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 100;
  const score = Math.max(0, Math.min(100, rawScore));

  let status: ComplianceStatus = 'compliant';
  if (score < 78 || (criticalFailed && score < threshold)) {
    status = 'non_compliant';
  } else if (score < threshold || criticalFailed) {
    status = 'review';
  }
  return { score, status };
}

function generateChecklistForProfile(
  zoneId: ZoneId,
  quality: number,
  rand: () => number
): ChecklistItemResult[] {
  const zone = ZONE_MAP[zoneId];
  return zone.checklistTemplates.map((tpl) => {
    const passProb = Math.min(0.99, Math.max(0.55, quality + (tpl.critical ? 0.03 : -0.02)));
    const passed = rand() < passProb;
    return {
      id: tpl.id,
      label: tpl.label,
      passed,
      critical: tpl.critical,
      note: passed
        ? undefined
        : tpl.critical
          ? '关键控制点未达标，需当班复检并留档'
          : '巡检发现残留水渍或记录缺漏，已提示复擦',
    };
  });
}

function buildInitialState(): CleaningWorkspaceState {
  const now = Date.now();
  const rand = seededRandom(20261201);
  const records: CleaningRecord[] = [];
  let seq = 1001;

  const stores: StoreInfo[] = STORE_PROFILES.map((p, idx) => ({
    ...p.store,
    lastSyncAt: new Date(now - (idx * 3 + 2) * 60 * 1000).toISOString(),
  }));

  // Generate 14 days of historical cleaning records across all 8 stores & 5 zones
  for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
    const baseDayMs = now - dayOffset * 24 * 60 * 60 * 1000;
    const d = new Date(baseDayMs);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');

    for (const profile of STORE_PROFILES) {
      // Each store logs 3 zones per day (rotating all 5 zones cleanly over 14 days)
      const dayZoneCount = dayOffset === 0 ? 3 : 4;
      for (let zIdx = 0; zIdx < dayZoneCount; zIdx++) {
        const zone = ZONE_DEFINITIONS[(dayOffset + zIdx + profile.store.code.charCodeAt(4)) % ZONE_DEFINITIONS.length];
        const shift = SHIFTS[zIdx % SHIFTS.length];
        const shiftHour = shift === '早班开档' ? 8 : shift === '午市交接' ? 14 : 21;
        const recDate = new Date(d);
        recDate.setHours(shiftHour, Math.floor(rand() * 48), Math.floor(rand() * 59), 0);

        if (recDate.getTime() > now - 3 * 60 * 1000) {
          recDate.setTime(now - (12 + zIdx * 18) * 60 * 1000);
        }

        const zonePenalty = profile.weakZone === zone.id ? -0.13 : 0;
        const drift = dayOffset < 4 && profile.store.id === 'st-sz01' ? -0.04 : 0;
        const quality = Math.max(0.62, Math.min(0.99, profile.baseQuality + zonePenalty + drift));

        const checklist = generateChecklistForProfile(zone.id, quality, rand);
        const { score, status } = evaluateRecordScore(zone.id, checklist, 90);
        const onTime = rand() < (profile.baseQuality > 0.9 ? 0.95 : 0.83);
        const durationMinutes = Math.max(
          12,
          Math.round(zone.standardDurationMinutes + (rand() - 0.45) * 10)
        );
        const inspector =
          profile.inspectors[Math.floor(rand() * profile.inspectors.length)];

        const recordedAt = recDate.toISOString();
        const syncedAt = new Date(recDate.getTime() + Math.floor(rand() * 180 + 20) * 1000).toISOString();

        const isOlder = dayOffset >= 3;
        const remediationStatus =
          status === 'non_compliant'
            ? isOlder
              ? 'resolved'
              : 'pending'
            : status === 'review' && !isOlder && rand() < 0.45
              ? 'pending'
              : 'none';

        records.push({
          id: `CLN-${yyyy}${mm}${dd}-${seq++}`,
          storeId: profile.store.id,
          zoneId: zone.id,
          shift,
          inspector,
          score,
          status,
          onTime,
          durationMinutes,
          checklist,
          source: 'auto_sync',
          recordedAt,
          syncedAt,
          reviewed: status === 'compliant' || isOlder,
          reviewNote:
            remediationStatus === 'resolved'
              ? '已安排值班经理现场复检并确认整改闭环'
              : undefined,
          remediationStatus,
        });
      }
    }
  }

  records.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

  const syncLogs: SyncLogEntry[] = [
    {
      id: `SYNC-${now - 600000}`,
      triggeredBy: 'auto_scheduler',
      startedAt: new Date(now - 600000).toISOString(),
      durationMs: 412,
      storesSynced: 8,
      newRecords: 5,
      dedupedRecords: 19,
      anomaliesDetected: 1,
      summary: '定时拉取 8 家门店清洁终端日志，新增 5 条记录并标记 1 条待整改异常',
    },
    {
      id: `SYNC-${now - 3600000}`,
      triggeredBy: 'auto_scheduler',
      startedAt: new Date(now - 3600000).toISOString(),
      durationMs: 386,
      storesSynced: 8,
      newRecords: 8,
      dedupedRecords: 14,
      anomaliesDetected: 2,
      summary: '定时拉取 8 家门店清洁终端日志，新增 8 条记录并识别 2 项排水/冷链扣分',
    },
    {
      id: `SYNC-${now - 7200000}`,
      triggeredBy: 'manual_all',
      startedAt: new Date(now - 7200000).toISOString(),
      durationMs: 528,
      storesSynced: 8,
      newRecords: 6,
      dedupedRecords: 11,
      anomaliesDetected: 0,
      summary: '管理员触发全网增量同步，所有终端校验通过',
    },
  ];

  return {
    stores,
    records,
    syncLogs,
    syncConfig: {
      autoSyncEnabled: true,
      intervalSeconds: 30,
      complianceThreshold: 90,
      lastSyncAt: new Date(now - 120000).toISOString(),
    },
  };
}

function loadState(): CleaningWorkspaceState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as CleaningWorkspaceState;
      if (Array.isArray(parsed.stores) && Array.isArray(parsed.records)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read persisted state, reinitializing:', err);
  }
  const initial = buildInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: CleaningWorkspaceState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save cleaning state:', err);
  }
}

let workspaceState: CleaningWorkspaceState = loadState();
const sseClients = new Set<Response>();

function broadcastUpdate(eventType: string, payload: unknown): void {
  const data = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

function sanitizeText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLength);
}

function sanitizeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function runSyncCycle(
  triggeredBy: SyncLogEntry['triggeredBy'],
  targetStoreId?: string
): { log: SyncLogEntry; addedRecords: CleaningRecord[] } {
  const startedAtMs = Date.now();
  const targetStores = targetStoreId
    ? workspaceState.stores.filter((s) => s.id === targetStoreId)
    : workspaceState.stores;

  const addedRecords: CleaningRecord[] = [];
  let dedupedRecords = 0;
  let anomaliesDetected = 0;

  // Determine how many stores emit fresh terminal logs in this sync pass
  const rand = seededRandom(startedAtMs);
  const storesToEmit = targetStoreId
    ? targetStores
    : targetStores.filter(() => rand() < (triggeredBy === 'manual_all' ? 0.55 : 0.3));

  const finalEmitList =
    storesToEmit.length > 0
      ? storesToEmit
      : targetStores.length > 0
        ? [targetStores[Math.floor(rand() * targetStores.length)]]
        : [];

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hour = now.getHours();
  const currentShift: ShiftName =
    hour < 11 ? '早班开档' : hour < 17 ? '午市交接' : '晚间收档';

  for (const store of targetStores) {
    store.lastSyncAt = now.toISOString();
    store.terminalStatus = 'connected';
    dedupedRecords += Math.floor(rand() * 3) + 1;
  }

  for (const store of finalEmitList) {
    const profile = STORE_PROFILES.find((p) => p.store.id === store.id);
    const zone = ZONE_DEFINITIONS[Math.floor(rand() * ZONE_DEFINITIONS.length)];
    const baseQuality = profile ? profile.baseQuality : 0.9;
    const zonePenalty = profile?.weakZone === zone.id ? -0.14 : 0;
    const quality = Math.max(0.65, Math.min(0.99, baseQuality + zonePenalty));

    const checklist = generateChecklistForProfile(zone.id, quality, rand);
    const { score, status } = evaluateRecordScore(
      zone.id,
      checklist,
      workspaceState.syncConfig.complianceThreshold
    );
    const onTime = rand() < (baseQuality > 0.9 ? 0.95 : 0.84);
    const inspectorList = profile?.inspectors ?? ['值班巡检员'];
    const inspector = inspectorList[Math.floor(rand() * inspectorList.length)];
    const durationMinutes = Math.max(
      14,
      Math.round(zone.standardDurationMinutes + (rand() - 0.45) * 8)
    );

    if (status !== 'compliant') {
      anomaliesDetected += 1;
    }

    const newRec: CleaningRecord = {
      id: `CLN-${yyyy}${mm}${dd}-${Math.floor(1000 + rand() * 8999)}`,
      storeId: store.id,
      zoneId: zone.id,
      shift: currentShift,
      inspector,
      score,
      status,
      onTime,
      durationMinutes,
      checklist,
      source: 'auto_sync',
      recordedAt: new Date(startedAtMs - Math.floor(rand() * 45) * 1000).toISOString(),
      syncedAt: now.toISOString(),
      reviewed: status === 'compliant',
      remediationStatus: status === 'non_compliant' ? 'pending' : 'none',
    };

    addedRecords.push(newRec);
  }

  if (addedRecords.length > 0) {
    workspaceState.records = [...addedRecords, ...workspaceState.records].slice(0, 600);
  }

  const durationMs = Math.max(120, Date.now() - startedAtMs + Math.floor(rand() * 240));
  const targetLabel = targetStoreId
    ? `${targetStores[0]?.name ?? targetStoreId}`
    : `${targetStores.length} 家门店`;

  const log: SyncLogEntry = {
    id: `SYNC-${startedAtMs}`,
    triggeredBy,
    startedAt: now.toISOString(),
    durationMs,
    storesSynced: targetStores.length,
    newRecords: addedRecords.length,
    dedupedRecords,
    anomaliesDetected,
    summary:
      anomaliesDetected > 0
        ? `同步 ${targetLabel} 完成：入库 ${addedRecords.length} 条新记录，去重 ${dedupedRecords} 条，识别 ${anomaliesDetected} 项合规预警`
        : `同步 ${targetLabel} 完成：入库 ${addedRecords.length} 条新记录，去重 ${dedupedRecords} 条，全部达标`,
  };

  workspaceState.syncLogs = [log, ...workspaceState.syncLogs].slice(0, 40);
  workspaceState.syncConfig.lastSyncAt = now.toISOString();

  saveState(workspaceState);
  broadcastUpdate('state_updated', workspaceState);

  return { log, addedRecords };
}

let autoSyncTimer: ReturnType<typeof setInterval> | null = null;

function rescheduleAutoSync(): void {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (!workspaceState.syncConfig.autoSyncEnabled) {
    return;
  }
  const intervalMs = workspaceState.syncConfig.intervalSeconds * 1000;
  autoSyncTimer = setInterval(() => {
    runSyncCycle('auto_scheduler');
  }, intervalMs);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // SSE stream for live auto-sync updates
  app.get('/api/sync/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Get complete workspace state
  app.get('/api/state', (_req: Request, res: Response) => {
    res.json(workspaceState);
  });

  // Trigger manual sync (all stores or single store)
  app.post('/api/sync/run', (req: Request, res: Response) => {
    const storeId = sanitizeText(req.body?.storeId, 40);
    if (storeId && !workspaceState.stores.some((s) => s.id === storeId)) {
      res.status(400).json({ error: '无效的门店标识' });
      return;
    }
    const result = runSyncCycle(storeId ? 'manual_store' : 'manual_all', storeId || undefined);
    res.json({
      state: workspaceState,
      log: result.log,
      addedRecords: result.addedRecords,
    });
  });

  // Update sync config (auto sync on/off, interval, compliance threshold)
  app.patch('/api/sync/config', (req: Request, res: Response) => {
    const nextConfig: SyncConfig = { ...workspaceState.syncConfig };

    if (typeof req.body?.autoSyncEnabled === 'boolean') {
      nextConfig.autoSyncEnabled = req.body.autoSyncEnabled;
    }
    if (
      typeof req.body?.intervalSeconds === 'number' &&
      VALID_INTERVALS.has(req.body.intervalSeconds)
    ) {
      nextConfig.intervalSeconds = req.body.intervalSeconds as SyncConfig['intervalSeconds'];
    }
    if (
      typeof req.body?.complianceThreshold === 'number' &&
      req.body.complianceThreshold >= 70 &&
      req.body.complianceThreshold <= 99
    ) {
      nextConfig.complianceThreshold = Math.round(req.body.complianceThreshold);
    }

    workspaceState.syncConfig = nextConfig;
    saveState(workspaceState);
    rescheduleAutoSync();
    broadcastUpdate('state_updated', workspaceState);
    res.json({ state: workspaceState });
  });

  // Create a new cleaning record (manual log or external terminal webhook)
  app.post('/api/records', (req: Request, res: Response) => {
    const storeId = sanitizeText(req.body?.storeId, 40);
    const zoneId = sanitizeText(req.body?.zoneId, 40) as ZoneId;
    const shift = sanitizeText(req.body?.shift, 20) as ShiftName;
    const inspector = sanitizeText(req.body?.inspector, 30);
    const durationRaw = Number(req.body?.durationMinutes);
    const onTime = Boolean(req.body?.onTime ?? true);
    const reviewNote = sanitizeText(req.body?.reviewNote, 240);
    const rawChecklist = Array.isArray(req.body?.checklist) ? req.body.checklist : [];

    if (!workspaceState.stores.some((s) => s.id === storeId)) {
      res.status(400).json({ error: '请选择有效的门店' });
      return;
    }
    if (!VALID_ZONE_IDS.has(zoneId)) {
      res.status(400).json({ error: '请选择有效的清洁分区' });
      return;
    }
    if (!VALID_SHIFTS.has(shift)) {
      res.status(400).json({ error: '请选择有效的作业班次' });
      return;
    }
    if (!inspector) {
      res.status(400).json({ error: '请填写清洁执行人姓名' });
      return;
    }

    const zone = ZONE_MAP[zoneId];
    const durationMinutes =
      Number.isFinite(durationRaw) && durationRaw >= 5 && durationRaw <= 180
        ? Math.round(durationRaw)
        : zone.standardDurationMinutes;

    const checklist: ChecklistItemResult[] = zone.checklistTemplates.map((tpl) => {
      const matched = rawChecklist.find(
        (item: unknown) =>
          typeof item === 'object' &&
          item !== null &&
          (item as { id?: unknown }).id === tpl.id
      ) as { passed?: unknown; note?: unknown } | undefined;

      const passed = matched ? Boolean(matched.passed) : true;
      const note = matched ? sanitizeText(matched.note, 160) : '';
      return {
        id: tpl.id,
        label: tpl.label,
        passed,
        critical: tpl.critical,
        note: note || undefined,
      };
    });

    const { score, status } = evaluateRecordScore(
      zoneId,
      checklist,
      workspaceState.syncConfig.complianceThreshold
    );

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');

    const source: RecordSource =
      req.body?.source === 'auto_sync' ? 'auto_sync' : 'manual';

    const record: CleaningRecord = {
      id: `CLN-${yyyy}${mm}${dd}-${Math.floor(1000 + Math.random() * 8999)}`,
      storeId,
      zoneId,
      shift,
      inspector,
      score,
      status,
      onTime,
      durationMinutes,
      checklist,
      source,
      recordedAt: now.toISOString(),
      syncedAt: now.toISOString(),
      reviewed: status === 'compliant',
      reviewNote: reviewNote || undefined,
      remediationStatus: status === 'non_compliant' ? 'pending' : 'none',
    };

    workspaceState.records = [record, ...workspaceState.records].slice(0, 600);
    const store = workspaceState.stores.find((s) => s.id === storeId);
    if (store) {
      store.lastSyncAt = now.toISOString();
      store.terminalStatus = 'connected';
    }

    saveState(workspaceState);
    broadcastUpdate('state_updated', workspaceState);
    res.status(201).json({ record, state: workspaceState });
  });

  // Review / update remediation status of a record
  app.patch('/api/records/:id', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 60);
    const target = workspaceState.records.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: '未找到对应的清洁记录' });
      return;
    }

    if (typeof req.body?.reviewed === 'boolean') {
      target.reviewed = req.body.reviewed;
    }
    if (
      req.body?.remediationStatus === 'none' ||
      req.body?.remediationStatus === 'pending' ||
      req.body?.remediationStatus === 'resolved'
    ) {
      target.remediationStatus = req.body.remediationStatus;
      if (req.body.remediationStatus === 'resolved') {
        target.reviewed = true;
      }
    }
    if (typeof req.body?.reviewNote === 'string') {
      target.reviewNote = sanitizeText(req.body.reviewNote, 240) || undefined;
    }

    saveState(workspaceState);
    broadcastUpdate('state_updated', workspaceState);
    res.json({ record: target, state: workspaceState });
  });

  // Delete a record
  app.delete('/api/records/:id', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 60);
    const beforeLen = workspaceState.records.length;
    workspaceState.records = workspaceState.records.filter((r) => r.id !== id);
    if (workspaceState.records.length === beforeLen) {
      res.status(404).json({ error: '未找到要删除的记录' });
      return;
    }
    saveState(workspaceState);
    broadcastUpdate('state_updated', workspaceState);
    res.json({ state: workspaceState });
  });

  // Batch CSV import endpoint
  app.post('/api/import/csv', (req: Request, res: Response) => {
    const csvText: string = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    if (!csvText.trim() || csvText.length > 200_000) {
      res.status(400).json({ error: 'CSV 内容为空或超出大小限制' });
      return;
    }

    const lines: string[] = csvText
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l: string) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV 至少需要包含表头和一行数据' });
      return;
    }
    if (lines.length > 201) {
      res.status(400).json({ error: '单次最多支持导入 200 条记录' });
      return;
    }

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');

    const imported: CleaningRecord[] = [];
    let skipped = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols: string[] = lines[i]
        .split(',')
        .map((c: string) => c.trim().replace(/^"|"$/g, ''));
      // Expected columns: 门店编码(如 SH-001), 清洁分区(名称或ID), 班次, 执行人, 得分(0-100), 是否按时(是/否), 耗时分钟
      const [storeCode, zoneRaw, shiftRaw, inspectorRaw, scoreRaw, onTimeRaw, durationRaw] =
        cols;

      const store = workspaceState.stores.find(
        (s) => s.code.toLowerCase() === (storeCode || '').toLowerCase() || s.name === storeCode
      );
      const zone = ZONE_DEFINITIONS.find(
        (z) => z.id === zoneRaw || z.name === zoneRaw || z.shortName === zoneRaw
      );
      const shift = VALID_SHIFTS.has(shiftRaw) ? (shiftRaw as ShiftName) : '早班开档';
      const inspector = sanitizeText(inspectorRaw, 30) || '批量导入人员';
      const scoreVal = Number(scoreRaw);

      if (!store || !zone || !Number.isFinite(scoreVal) || scoreVal < 0 || scoreVal > 100) {
        skipped += 1;
        continue;
      }

      const score = Math.round(scoreVal);
      const onTime = onTimeRaw !== '否' && onTimeRaw?.toLowerCase() !== 'false';
      const durationMinutes =
        Number.isFinite(Number(durationRaw)) && Number(durationRaw) >= 5
          ? Math.min(180, Math.round(Number(durationRaw)))
          : zone.standardDurationMinutes;

      const status: ComplianceStatus =
        score >= workspaceState.syncConfig.complianceThreshold
          ? 'compliant'
          : score >= 78
            ? 'review'
            : 'non_compliant';

      const checklist: ChecklistItemResult[] = zone.checklistTemplates.map((tpl, idx) => {
        const passed = score >= 95 ? true : score >= 80 ? idx !== zone.checklistTemplates.length - 1 : idx < 2;
        return {
          id: tpl.id,
          label: tpl.label,
          passed,
          critical: tpl.critical,
          note: passed ? undefined : '批量导入记录标记未通过',
        };
      });

      imported.push({
        id: `IMP-${yyyy}${mm}${dd}-${Math.floor(1000 + Math.random() * 8999)}`,
        storeId: store.id,
        zoneId: zone.id,
        shift,
        inspector,
        score,
        status,
        onTime,
        durationMinutes,
        checklist,
        source: 'csv_import',
        recordedAt: now.toISOString(),
        syncedAt: now.toISOString(),
        reviewed: status === 'compliant',
        remediationStatus: status === 'non_compliant' ? 'pending' : 'none',
      });
    }

    if (imported.length === 0) {
      res.status(400).json({ error: '未解析到有效记录，请检查门店编码与分区名称是否匹配模板' });
      return;
    }

    workspaceState.records = [...imported, ...workspaceState.records].slice(0, 600);
    const log: SyncLogEntry = {
      id: `SYNC-${Date.now()}`,
      triggeredBy: 'csv_import',
      startedAt: now.toISOString(),
      durationMs: 145,
      storesSynced: new Set(imported.map((r) => r.storeId)).size,
      newRecords: imported.length,
      dedupedRecords: skipped,
      anomaliesDetected: imported.filter((r) => r.status !== 'compliant').length,
      summary: `CSV 批量导入完成：成功入库 ${imported.length} 条记录${skipped > 0 ? `，跳过无效行 ${skipped} 条` : ''}`,
    };
    workspaceState.syncLogs = [log, ...workspaceState.syncLogs].slice(0, 40);
    saveState(workspaceState);
    broadcastUpdate('state_updated', workspaceState);

    res.json({ importedCount: imported.length, skipped, state: workspaceState });
  });

  // Export comparison report as UTF-8 BOM CSV
  app.get('/api/reports/export', (req: Request, res: Response) => {
    const daysRaw = Number(req.query.days);
    const days = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 90 ? daysRaw : 14;
    const region = sanitizeText(req.query.region, 20);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const filteredStores =
      region && region !== 'all'
        ? workspaceState.stores.filter((s) => s.region === region)
        : workspaceState.stores;
    const storeIds = new Set(filteredStores.map((s) => s.id));

    const records = workspaceState.records.filter(
      (r) => storeIds.has(r.storeId) && new Date(r.recordedAt).getTime() >= cutoff
    );

    const headers = [
      '记录编号',
      '门店编码',
      '门店名称',
      '所属区域',
      '清洁分区',
      '班次',
      '执行人',
      '合规得分',
      '合规状态',
      '是否按时',
      '耗时(分钟)',
      '同步来源',
      '整改状态',
      '提交时间',
    ];

    const rows = records.map((r) => {
      const st = workspaceState.stores.find((s) => s.id === r.storeId);
      const zoneName = ZONE_MAP[r.zoneId]?.name ?? r.zoneId;
      const statusText =
        r.status === 'compliant' ? '合规达标' : r.status === 'review' ? '待复核' : '不合规';
      const sourceText =
        r.source === 'auto_sync' ? '终端同步' : r.source === 'csv_import' ? 'CSV导入' : '手动补录';
      const remText =
        r.remediationStatus === 'pending'
          ? '待整改'
          : r.remediationStatus === 'resolved'
            ? '已闭环'
            : '无需整改';
      return [
        r.id,
        st?.code ?? r.storeId,
        st?.name ?? '',
        st?.region ?? '',
        zoneName,
        r.shift,
        r.inspector,
        r.score,
        statusText,
        r.onTime ? '是' : '否',
        r.durationMinutes,
        sourceText,
        remText,
        r.recordedAt.replace('T', ' ').slice(0, 19),
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });

    const csv = `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${rows.join('\n')}`;
    const filename = `store-cleaning-report-${days}d.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  rescheduleAutoSync();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cleaning Compliance Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
