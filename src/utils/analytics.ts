import {
  CleaningRecord,
  RegionName,
  StoreInfo,
  ZONE_DEFINITIONS,
  ZoneId,
} from '../types/cleaning';

export interface StoreMetrics {
  store: StoreInfo;
  totalRecords: number;
  avgScore: number;
  complianceRate: number;
  onTimeRate: number;
  avgDuration: number;
  openIssues: number;
  nonCompliantCount: number;
  reviewCount: number;
  zoneScores: Record<ZoneId, number>;
  zoneCounts: Record<ZoneId, number>;
  topFailureItem: string;
  grade: '优秀' | '达标' | '需整改';
}

export interface DailyTrendPoint {
  dateKey: string; // YYYY-MM-DD
  label: string; // MM/DD
  overallScore: number;
  storeScores: Record<string, number | null>;
}

export interface FailureFrequency {
  label: string;
  zoneId: ZoneId;
  zoneName: string;
  count: number;
  affectedStores: number;
}

export function filterRecordsByDays(
  records: CleaningRecord[],
  days: number,
  referenceIso?: string
): CleaningRecord[] {
  const refTime = referenceIso ? new Date(referenceIso).getTime() : Date.now();
  const cutoff = refTime - days * 24 * 60 * 60 * 1000;
  return records.filter((r) => new Date(r.recordedAt).getTime() >= cutoff);
}

export function computeStoreMetrics(
  stores: StoreInfo[],
  records: CleaningRecord[],
  threshold = 90
): StoreMetrics[] {
  return stores.map((store) => {
    const storeRecs = records.filter((r) => r.storeId === store.id);
    const total = storeRecs.length;

    const avgScore =
      total > 0
        ? Number((storeRecs.reduce((sum, r) => sum + r.score, 0) / total).toFixed(1))
        : 0;

    const compliantCount = storeRecs.filter(
      (r) => r.score >= threshold && r.status !== 'non_compliant'
    ).length;
    const complianceRate =
      total > 0 ? Number(((compliantCount / total) * 100).toFixed(1)) : 0;

    const onTimeCount = storeRecs.filter((r) => r.onTime).length;
    const onTimeRate =
      total > 0 ? Number(((onTimeCount / total) * 100).toFixed(1)) : 0;

    const avgDuration =
      total > 0
        ? Number(
            (storeRecs.reduce((sum, r) => sum + r.durationMinutes, 0) / total).toFixed(1)
          )
        : 0;

    const nonCompliantCount = storeRecs.filter(
      (r) => r.status === 'non_compliant'
    ).length;
    const reviewCount = storeRecs.filter((r) => r.status === 'review').length;
    const openIssues = storeRecs.filter(
      (r) => r.remediationStatus === 'pending' || (!r.reviewed && r.status !== 'compliant')
    ).length;

    const zoneScores = {} as Record<ZoneId, number>;
    const zoneCounts = {} as Record<ZoneId, number>;
    for (const z of ZONE_DEFINITIONS) {
      const zRecs = storeRecs.filter((r) => r.zoneId === z.id);
      zoneCounts[z.id] = zRecs.length;
      zoneScores[z.id] =
        zRecs.length > 0
          ? Number((zRecs.reduce((s, r) => s + r.score, 0) / zRecs.length).toFixed(1))
          : 0;
    }

    const failCounter = new Map<string, number>();
    for (const rec of storeRecs) {
      for (const item of rec.checklist) {
        if (!item.passed) {
          failCounter.set(item.label, (failCounter.get(item.label) ?? 0) + 1);
        }
      }
    }
    let topFailureItem = '无高频扣分项';
    let topFailCount = 0;
    for (const [label, count] of failCounter.entries()) {
      if (count > topFailCount) {
        topFailCount = count;
        topFailureItem = `${label} (${count}次)`;
      }
    }

    const grade: '优秀' | '达标' | '需整改' =
      avgScore >= 95 ? '优秀' : avgScore >= threshold ? '达标' : '需整改';

    return {
      store,
      totalRecords: total,
      avgScore,
      complianceRate,
      onTimeRate,
      avgDuration,
      openIssues,
      nonCompliantCount,
      reviewCount,
      zoneScores,
      zoneCounts,
      topFailureItem,
      grade,
    };
  });
}

export function computeDailyTrends(
  stores: StoreInfo[],
  records: CleaningRecord[],
  days: number
): DailyTrendPoint[] {
  const latestMs =
    records.length > 0
      ? Math.max(...records.map((r) => new Date(r.recordedAt).getTime()))
      : Date.now();
  const anchor = new Date(latestMs);
  anchor.setHours(0, 0, 0, 0);

  const points: DailyTrendPoint[] = [];

  for (let offset = days - 1; offset >= 0; offset--) {
    const d = new Date(anchor.getTime() - offset * 24 * 60 * 60 * 1000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const label = `${mm}/${dd}`;

    const dayRecs = records.filter((r) => r.recordedAt.slice(0, 10) === dateKey);
    const overallScore =
      dayRecs.length > 0
        ? Number((dayRecs.reduce((s, r) => s + r.score, 0) / dayRecs.length).toFixed(1))
        : 0;

    const storeScores: Record<string, number | null> = {};
    for (const st of stores) {
      const stRecs = dayRecs.filter((r) => r.storeId === st.id);
      storeScores[st.id] =
        stRecs.length > 0
          ? Number((stRecs.reduce((s, r) => s + r.score, 0) / stRecs.length).toFixed(1))
          : null;
    }

    points.push({ dateKey, label, overallScore, storeScores });
  }

  return points;
}

export function computeRegionSummary(
  storeMetrics: StoreMetrics[]
): {
  region: RegionName;
  storeCount: number;
  avgScore: number;
  complianceRate: number;
  onTimeRate: number;
  openIssues: number;
}[] {
  const regions: RegionName[] = ['华东区', '华南区', '华北区'];
  return regions.map((region) => {
    const list = storeMetrics.filter((m) => m.store.region === region);
    const n = list.length;
    if (n === 0) {
      return {
        region,
        storeCount: 0,
        avgScore: 0,
        complianceRate: 0,
        onTimeRate: 0,
        openIssues: 0,
      };
    }
    return {
      region,
      storeCount: n,
      avgScore: Number((list.reduce((s, m) => s + m.avgScore, 0) / n).toFixed(1)),
      complianceRate: Number(
        (list.reduce((s, m) => s + m.complianceRate, 0) / n).toFixed(1)
      ),
      onTimeRate: Number((list.reduce((s, m) => s + m.onTimeRate, 0) / n).toFixed(1)),
      openIssues: list.reduce((s, m) => s + m.openIssues, 0),
    };
  });
}

export function computeTopFailures(records: CleaningRecord[], limit = 6): FailureFrequency[] {
  const map = new Map<
    string,
    { label: string; zoneId: ZoneId; count: number; stores: Set<string> }
  >();

  for (const rec of records) {
    for (const item of rec.checklist) {
      if (!item.passed) {
        const key = `${rec.zoneId}::${item.label}`;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
          existing.stores.add(rec.storeId);
        } else {
          map.set(key, {
            label: item.label,
            zoneId: rec.zoneId,
            count: 1,
            stores: new Set([rec.storeId]),
          });
        }
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((entry) => ({
      label: entry.label,
      zoneId: entry.zoneId,
      zoneName:
        ZONE_DEFINITIONS.find((z) => z.id === entry.zoneId)?.name ?? entry.zoneId,
      count: entry.count,
      affectedStores: entry.stores.size,
    }));
}

export function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

export function formatTimeOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${min}:${sec}`;
}

export function statusLabel(status: CleaningRecord['status']): string {
  if (status === 'compliant') return '合规达标';
  if (status === 'review') return '待复核';
  return '不合规';
}

export function sourceLabel(source: CleaningRecord['source']): string {
  if (source === 'auto_sync') return '终端同步';
  if (source === 'csv_import') return 'CSV导入';
  return '手动补录';
}
