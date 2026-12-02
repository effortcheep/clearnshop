export type ZoneId =
  | 'front_hall'
  | 'kitchen_prep'
  | 'cold_chain'
  | 'utensil_sanitation'
  | 'drainage';

export type RegionName = '华东区' | '华南区' | '华北区';

export type ShiftName = '早班开档' | '午市交接' | '晚间收档';

export type ComplianceStatus = 'compliant' | 'review' | 'non_compliant';

export type RecordSource = 'auto_sync' | 'manual' | 'csv_import';

export type RemediationStatus = 'none' | 'pending' | 'resolved';

export type TerminalChannel = 'POS巡检终端' | '企业微信表单' | 'IoT传感网关';

export interface ZoneDefinition {
  id: ZoneId;
  name: string;
  shortName: string;
  standardDurationMinutes: number;
  checklistTemplates: {
    id: string;
    label: string;
    weight: number;
    critical?: boolean;
  }[];
}

export interface StoreInfo {
  id: string;
  code: string;
  name: string;
  region: RegionName;
  city: string;
  manager: string;
  terminalId: string;
  channel: TerminalChannel;
  terminalStatus: 'connected' | 'delayed';
  lastSyncAt: string;
  targetScore: number;
}

export interface ChecklistItemResult {
  id: string;
  label: string;
  passed: boolean;
  critical?: boolean;
  note?: string;
}

export interface CleaningRecord {
  id: string;
  storeId: string;
  zoneId: ZoneId;
  shift: ShiftName;
  inspector: string;
  score: number;
  status: ComplianceStatus;
  onTime: boolean;
  durationMinutes: number;
  checklist: ChecklistItemResult[];
  source: RecordSource;
  recordedAt: string;
  syncedAt: string;
  reviewed: boolean;
  reviewNote?: string;
  remediationStatus: RemediationStatus;
}

export interface SyncLogEntry {
  id: string;
  triggeredBy: 'auto_scheduler' | 'manual_all' | 'manual_store' | 'csv_import';
  startedAt: string;
  durationMs: number;
  storesSynced: number;
  newRecords: number;
  dedupedRecords: number;
  anomaliesDetected: number;
  summary: string;
}

export interface SyncConfig {
  autoSyncEnabled: boolean;
  intervalSeconds: 15 | 30 | 60 | 300;
  complianceThreshold: number;
  lastSyncAt: string;
}

export interface CleaningWorkspaceState {
  stores: StoreInfo[];
  records: CleaningRecord[];
  syncLogs: SyncLogEntry[];
  syncConfig: SyncConfig;
}

export const ZONE_DEFINITIONS: ZoneDefinition[] = [
  {
    id: 'front_hall',
    name: '前厅客区',
    shortName: '前厅',
    standardDurationMinutes: 22,
    checklistTemplates: [
      { id: 'fh_1', label: '餐桌台面与座椅75%酒精擦拭', weight: 25 },
      { id: 'fh_2', label: '地面防滑湿拖及水渍收干', weight: 25 },
      { id: 'fh_3', label: '门把手、取餐口与自助屏高频消毒', weight: 25 },
      { id: 'fh_4', label: '垃圾桶套袋更换及桶身除味清洁', weight: 25 },
    ],
  },
  {
    id: 'kitchen_prep',
    name: '后厨操作台',
    shortName: '操作台',
    standardDurationMinutes: 35,
    checklistTemplates: [
      { id: 'kp_1', label: '不锈钢备餐台去油与食品级消杀', weight: 30, critical: true },
      { id: 'kp_2', label: '生熟砧板色标分类清洗并沥干', weight: 25, critical: true },
      { id: 'kp_3', label: '刀具紫外线消毒柜归位及台账登记', weight: 25 },
      { id: 'kp_4', label: '灶台挡板与抽油烟机油网擦拭', weight: 20 },
    ],
  },
  {
    id: 'cold_chain',
    name: '冷链冰箱',
    shortName: '冷链',
    standardDurationMinutes: 25,
    checklistTemplates: [
      { id: 'cc_1', label: '冷藏/冷冻温控探头读数在标准区间', weight: 30, critical: true },
      { id: 'cc_2', label: '门封胶条除霉擦拭与异味排查', weight: 25 },
      { id: 'cc_3', label: '货架分层清洁及食材效期标签核查', weight: 25 },
      { id: 'cc_4', label: '冷凝水接水盘及底部托盘清理', weight: 20 },
    ],
  },
  {
    id: 'utensil_sanitation',
    name: '器具消杀',
    shortName: '消杀',
    standardDurationMinutes: 28,
    checklistTemplates: [
      { id: 'us_1', label: '高温洗碗机漂洗水温≥82℃核验', weight: 30, critical: true },
      { id: 'us_2', label: '餐具表面ATP荧光/洁净度抽检合格', weight: 30, critical: true },
      { id: 'us_3', label: '色标抹布次氯酸钠浸泡浓度达标', weight: 20 },
      { id: 'us_4', label: '保洁柜密封完好与器具倒扣存放', weight: 20 },
    ],
  },
  {
    id: 'drainage',
    name: '排水与地漏',
    shortName: '排水',
    standardDurationMinutes: 30,
    checklistTemplates: [
      { id: 'dr_1', label: '明沟残渣清掏与沟壁油脂刷洗', weight: 30 },
      { id: 'dr_2', label: '隔油池滤网清理与排油记录闭环', weight: 30, critical: true },
      { id: 'dr_3', label: '地漏防臭芯拆洗及消毒液冲刷', weight: 20 },
      { id: 'dr_4', label: '墙角防潮除垢与灭蝇灯黏虫板检查', weight: 20 },
    ],
  },
];

export const ZONE_MAP: Record<ZoneId, ZoneDefinition> = ZONE_DEFINITIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ZoneId, ZoneDefinition>
);

export const SHIFTS: ShiftName[] = ['早班开档', '午市交接', '晚间收档'];
export const REGIONS: RegionName[] = ['华东区', '华南区', '华北区'];
