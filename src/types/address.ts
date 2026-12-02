export type ParserBackend = 'structbert' | 'qwen3' | 'none';

export type LegacyMatchStatus = '匹配' | '需复核' | '未匹配';

export type FinalDecision = '是' | '否' | '';

export type ManualLabel = 1 | 0 | null;

export interface StructuredAddress {
  prov: string;
  city: string;
  district: string;
  town: string;
  community: string;
  road: string;
  no: string;
  intersection: string;
  distance: string;
  poi: string;
  subpoi: string;
  houseno: string;
  cellno: string;
  floorno: string;
  assist: string;
  canonical_address: string;
}

export interface MasterStore extends StructuredAddress {
  id: string; // Deduplication primary key derived from normalized name + address
  name: string;
  address: string;
  lon: number | null;
  lat: number | null;
  taskids: string[];
  source_ids: string[];
  updatedAt: string;
}

export interface MasterImportSummary {
  id: string;
  fileName: string;
  mode: 'merge' | 'rebuild';
  parserBackend: ParserBackend;
  rawRows: number;
  uniqueStoresAfter: number;
  mergedDuplicates: number;
  importedAt: string;
}

export interface MatchCandidate {
  storeId: string;
  sourceIds: string[];
  name: string;
  address: string;
  canonicalAddress: string;
  prov: string;
  city: string;
  district: string;
  road: string;
  no: string;
  poi: string;
  houseno: string;
  cellno: string;
  floorno: string;
  intersection: string;
  distance: string;
  vectorScore: number;
  compositeScore: number;
  gpsDistanceM: number | null;
  roadMatch: boolean;
  noMatch: boolean;
}

export interface MatchResultRow {
  rowId: string;
  rowIndex: number;
  rawRow: Record<string, string>;
  queryName: string;
  queryAddress: string;
  queryProv: string;
  queryCity: string;
  queryDistrict: string;
  queryLon: number | null;
  queryLat: number | null;
  queryStructured: StructuredAddress;

  // Output columns aligned with README §6.3
  matchStatus: LegacyMatchStatus;
  compositeScore: number;
  vectorScore: number;
  noMatch: boolean | null;
  roadMatch: boolean | null;
  gpsDistanceM: number | null;
  matchedStoreId: string;
  matchedSourceIds: string[];
  matchedStoreName: string;
  matchedStoreAddress: string;
  top3Candidates: MatchCandidate[];
  finalDecision: FinalDecision;
  confidence: number | null;
  decisionReason: string;

  // Optional human audit feedback (labels/标注任务.xlsx)
  manualLabel: ManualLabel;
  manualNote: string;
}

export type MatchBatchStatus = 'processing' | 'completed' | 'failed';

export interface MatchBatch {
  id: string;
  fileName: string;
  sheetName: string;
  headerRow: number;
  createdAt: string;
  status: MatchBatchStatus;
  progress?: number;
  statusMessage?: string;
  parserBackend: ParserBackend;
  useGps: boolean;
  threshold: number;
  totalRows: number;
  yesCount: number;
  noCount: number;
  unmatchedCount: number;
  conflictCount: number; // 匹配状态=匹配 但 最终判定=否
  nearThresholdCount: number;
  originalHeaders: string[];
  results: MatchResultRow[];
}

export interface ColumnMapping {
  addressCol: string;
  nameCol: string;
  provCol: string;
  cityCol: string;
  districtCol: string;
  lonCol: string;
  latCol: string;
}

export interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: ParsedSheet[];
}

export interface BackendConnectionConfig {
  mode: 'local' | 'remote';
  baseUrl: string;
  masterUploadPath: string;
  masterQueryPath: string;
  batchMatchPath: string;
}
