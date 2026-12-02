import {
  ColumnMapping,
  FinalDecision,
  LegacyMatchStatus,
  MasterImportSummary,
  MasterStore,
  MatchBatch,
  MatchCandidate,
  MatchResultRow,
  ParserBackend,
  StructuredAddress,
} from '../types/address';

/**
 * Normalize punctuation, whitespace, full-width characters for dedup keys and comparisons.
 */
export function normalizeText(raw: string): string {
  return (raw ?? '')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s\-_()（）【】[\].,，。、；;:'"“”‘’]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Deterministic 32-bit FNV-1a derived stable primary key from normalized name + address
 * matching README deduplication rule: 去重键 = 门店名称 + 地址本身
 */
export function buildDedupStoreId(name: string, address: string): string {
  const key = `${normalizeText(name)}|${normalizeText(address)}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (hash >>> 0) % 900000 + 100000;
  return String(num);
}

/**
 * Extract structured Chinese address fields (prov/city/district/town/road/no/intersection/
 * distance/poi/subpoi/houseno/cellno/floorno/canonical_address) mirroring StructBERT/Qwen3 schema.
 */
export function parseChineseAddress(
  rawAddress: string,
  hintProv = '',
  hintCity = '',
  hintDistrict = ''
): StructuredAddress {
  let text = (rawAddress ?? '').trim();

  const provMatch = text.match(
    /(北京市|上海市|天津市|重庆市|[\u4e00-\u9fa5]{2,5}(?:省|自治区|特别行政区))/
  );
  const prov = hintProv || provMatch?.[1] || '';

  const cityMatch = text.match(
    /(北京市|上海市|天津市|重庆市|[\u4e00-\u9fa5]{2,6}(?:市|自治州|地区))/
  );
  const city = hintCity || cityMatch?.[1] || '';

  const districtMatch = text.match(
    /([\u4e00-\u9fa5]{2,6}(?:区|县|旗|市辖区))/
  );
  const district = hintDistrict || districtMatch?.[1] || '';

  // Strip administrative prefix before road extraction (mirrors README §10 rule 5)
  let body = text;
  for (const part of [prov, city, district]) {
    if (part && body.startsWith(part)) {
      body = body.slice(part.length);
    }
  }

  const townMatch = body.match(/([\u4e00-\u9fa5]{2,6}(?:街道|镇|乡))/);
  const town = townMatch?.[1] || '';
  if (town) body = body.replace(town, '');

  // Intersection: e.g. "文一西路与崇义路交叉口"
  const interMatch = body.match(
    /(?:与|和)([\u4e00-\u9fa5]{2,8}(?:大道|大街|公路|路|街|巷))(?:交[叉汇]口|路口|口)/
  );
  const intersection = interMatch?.[1] || '';

  // Relative direction / distance: e.g. "东北角", "向东50米", "西侧100米"
  const distMatch = body.match(
    /((?:向)?(?:东南|东北|西南|西北|东|南|西|北)(?:侧|边|角|方向|面)?\d{1,4}米|(?:东南|东北|西南|西北)角)/
  );
  const distance = distMatch?.[1] || '';

  // Road name
  const roadMatch = body.match(
    /([\u4e00-\u9fa5A-Za-z0-9]{2,10}?(?:大道|大街|中路|东路|西路|南路|北路|公路|胡同|巷|路|街))/
  );
  let road = roadMatch?.[1] || '';
  if (road && (road.includes('米') || road.includes('车站'))) {
    road = ''; // Guard against noisy pseudo-roads per README §10
  }

  // House / street number (门牌号)
  const noMatch = body.match(/(\d{1,5}(?:[-－]\d{1,3})?号(?:附\d+号)?)/);
  const no = noMatch?.[1] || '';

  // Building / Unit / Floor / Room
  const housenoMatch = body.match(/([A-Za-z0-9一二三四五六七八九十]{1,4}(?:号楼|栋|幢|座|期))/);
  const houseno = housenoMatch?.[1] || '';

  const cellnoMatch = body.match(/([A-Za-z0-9一二三四五六七八九十]{1,3}单元)/);
  const cellno = cellnoMatch?.[1] || '';

  const floornoMatch = body.match(/((?:负|B|F)?\d{1,2}(?:层|楼|F)|[0-9]{3,4}室|铺\d{1,4}|\d{1,3}号商铺)/i);
  const floorno = floornoMatch?.[1] || '';

  // Community / POI extraction
  const communityMatch = body.match(/([\u4e00-\u9fa5]{2,8}(?:小区|花园|公寓|新村|雅苑|公馆|家园))/);
  const community = communityMatch?.[1] || '';

  const poiMatch = body.match(
    /([\u4e00-\u9fa5A-Za-z0-9]{2,12}(?:广场|中心|大厦|商城|银泰|太古里|太古汇|万达|印象城|亲橙里|商业街|产业园|科技园|超市|百货|城|里|天地|荟|汇))/
  );
  const poi = poiMatch?.[1] || '';

  const subpoiMatch = body.match(/([东西南北]区|[一二三四]期|裙楼|底商|商业街)/);
  const subpoi = subpoiMatch?.[1] || '';

  const assist = [intersection ? `${intersection}交叉口` : '', distance]
    .filter(Boolean)
    .join('');

  const canonicalParts = [
    prov,
    city && city !== prov ? city : '',
    district,
    town,
    road,
    no,
    intersection ? `与${intersection}交叉口` : '',
    community,
    poi,
    subpoi,
    houseno,
    cellno,
    floorno,
    distance,
  ].filter(Boolean);

  const canonical_address =
    canonicalParts.length > 0 ? canonicalParts.join('') : rawAddress.trim();

  return {
    prov,
    city,
    district,
    town,
    community,
    road,
    no,
    intersection,
    distance,
    poi,
    subpoi,
    houseno,
    cellno,
    floorno,
    assist,
    canonical_address,
  };
}

/**
 * Haversine distance in meters between two GCJ02 coordinates.
 */
export function haversineMeters(
  lon1: number | null,
  lat1: number | null,
  lon2: number | null,
  lat2: number | null
): number | null {
  if (
    lon1 === null ||
    lat1 === null ||
    lon2 === null ||
    lat2 === null ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon2) ||
    !Number.isFinite(lat2)
  ) {
    return null;
  }
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Character bigram cosine similarity approximating BGE-M3 dense address similarity in-browser.
 */
function bigramCosine(a: string, b: string): number {
  const s1 = normalizeText(a);
  const s2 = normalizeText(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1.0;

  const grams = (str: string) => {
    const map = new Map<string, number>();
    if (str.length === 1) {
      map.set(str, 1);
      return map;
    }
    for (let i = 0; i < str.length - 1; i++) {
      const g = str.slice(i, i + 2);
      map.set(g, (map.get(g) ?? 0) + 1);
    }
    return map;
  };

  const m1 = grams(s1);
  const m2 = grams(s2);
  let dot = 0;
  let norm1 = 0;
  let norm2 = 0;

  for (const [k, v] of m1.entries()) {
    norm1 += v * v;
    const v2 = m2.get(k);
    if (v2) dot += v * v2;
  }
  for (const v of m2.values()) {
    norm2 += v * v;
  }

  if (norm1 === 0 || norm2 === 0) return 0;
  return dot / (Math.sqrt(norm1) * Math.sqrt(norm2));
}

function parseNumberOrNull(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/**
 * Ingest master CSV rows (省,市,区,id,marketname,address,longitude,latitude,lon_gd,lat_gd,taskid)
 * with deduplication by normalized (name + address), merging source_ids & taskids.
 */
export function ingestMasterCsvRows(
  existingStores: MasterStore[],
  rows: Record<string, string>[],
  mode: 'merge' | 'rebuild',
  parserBackend: ParserBackend,
  fileName: string
): { stores: MasterStore[]; summary: MasterImportSummary } {
  const now = new Date().toISOString();
  const map = new Map<string, MasterStore>();

  if (mode === 'merge') {
    for (const st of existingStores) {
      map.set(st.id, {
        ...st,
        source_ids: [...st.source_ids],
        taskids: [...st.taskids],
      });
    }
  }

  let validRawRows = 0;
  let mergedDuplicates = 0;

  for (const row of rows) {
    const name =
      row['marketname'] ||
      row['门店名称'] ||
      row['门店名'] ||
      row['name'] ||
      '';
    const address =
      row['address'] ||
      row['标准地址'] ||
      row['门店地址'] ||
      row['地址'] ||
      '';
    if (!address && !name) continue;
    validRawRows += 1;

    const prov = row['省'] || row['prov'] || row['province'] || '';
    const city = row['市'] || row['city'] || '';
    const district = row['区'] || row['district'] || '';
    const srcId = (row['id'] || row['门店ID'] || '').trim();
    const taskId = (row['taskid'] || '').trim();

    // Prefer lon_gd / lat_gd (GCJ02) per README §3
    const lon =
      parseNumberOrNull(row['lon_gd']) ?? parseNumberOrNull(row['longitude']);
    const lat =
      parseNumberOrNull(row['lat_gd']) ?? parseNumberOrNull(row['latitude']);

    const dedupId = buildDedupStoreId(name, address);
    const existing = map.get(dedupId);

    if (existing) {
      mergedDuplicates += 1;
      if (srcId && !existing.source_ids.includes(srcId)) {
        existing.source_ids.push(srcId);
      }
      if (taskId && !existing.taskids.includes(taskId)) {
        existing.taskids.push(taskId);
      }
      if (existing.lon === null && lon !== null) existing.lon = lon;
      if (existing.lat === null && lat !== null) existing.lat = lat;
      existing.updatedAt = now;
    } else {
      const structured =
        parserBackend === 'none'
          ? {
              prov,
              city,
              district,
              town: '',
              community: '',
              road: '',
              no: '',
              intersection: '',
              distance: '',
              poi: '',
              subpoi: '',
              houseno: '',
              cellno: '',
              floorno: '',
              assist: '',
              canonical_address: `${prov}${city}${district}${address}`,
            }
          : parseChineseAddress(address, prov, city, district);

      map.set(dedupId, {
        id: dedupId,
        name: name || '未命名门店',
        address,
        ...structured,
        lon,
        lat,
        source_ids: srcId ? [srcId] : [dedupId],
        taskids: taskId ? [taskId] : [],
        updatedAt: now,
      });
    }
  }

  const stores = Array.from(map.values());
  const summary: MasterImportSummary = {
    id: `BUILD-${Date.now()}`,
    fileName,
    mode,
    parserBackend,
    rawRows: validRawRows,
    uniqueStoresAfter: stores.length,
    mergedDuplicates,
    importedAt: now,
  };

  return { stores, summary };
}

/**
 * Search master store DB for Top-K candidates for a single query.
 */
export function searchMasterStores(
  stores: MasterStore[],
  queryAddr: string,
  queryName: string,
  queryStructured: StructuredAddress,
  queryLon: number | null,
  queryLat: number | null,
  useGps: boolean,
  topK = 3
): MatchCandidate[] {
  // Province/city pre-filter when available (fallback to full set if no match)
  let pool = stores;
  if (queryStructured.city) {
    const cityNorm = queryStructured.city.replace(/市$/, '');
    const narrowed = stores.filter((s) => s.city.includes(cityNorm));
    if (narrowed.length > 0) pool = narrowed;
  } else if (queryStructured.prov) {
    const provNorm = queryStructured.prov.replace(/省|市$/, '');
    const narrowed = stores.filter((s) => s.prov.includes(provNorm));
    if (narrowed.length > 0) pool = narrowed;
  }

  const scored: MatchCandidate[] = pool.map((st) => {
    const rawSim = bigramCosine(queryAddr, st.address);
    const canonSim = bigramCosine(queryStructured.canonical_address, st.canonical_address);
    const vectorScore = Number(Math.min(1, Math.max(rawSim, canonSim * 0.96 + 0.04)).toFixed(4));

    const roadMatch = Boolean(
      queryStructured.road && st.road && normalizeText(queryStructured.road) === normalizeText(st.road)
    );
    const noMatch = Boolean(
      queryStructured.no && st.no && normalizeText(queryStructured.no) === normalizeText(st.no)
    );
    const nameSim = queryName ? bigramCosine(queryName, st.name) : 0;
    const gpsDistanceM = useGps
      ? haversineMeters(queryLon, queryLat, st.lon, st.lat)
      : null;

    let composite = vectorScore * 0.78 + nameSim * 0.14;
    if (roadMatch) composite += 0.08;
    if (noMatch) composite += 0.1;
    if (gpsDistanceM !== null) {
      if (gpsDistanceM <= 100) composite += 0.08;
      else if (gpsDistanceM <= 500) composite += 0.03;
      else if (gpsDistanceM > 2000) composite -= 0.12;
    }

    return {
      storeId: st.id,
      sourceIds: st.source_ids,
      name: st.name,
      address: st.address,
      canonicalAddress: st.canonical_address,
      prov: st.prov,
      city: st.city,
      district: st.district,
      road: st.road,
      no: st.no,
      poi: st.poi,
      houseno: st.houseno,
      cellno: st.cellno,
      floorno: st.floorno,
      intersection: st.intersection,
      distance: st.distance,
      vectorScore,
      compositeScore: Number(composite.toFixed(4)),
      gpsDistanceM,
      roadMatch,
      noMatch,
    };
  });

  scored.sort((a, b) => b.compositeScore - a.compositeScore);
  return scored.slice(0, topK);
}

/**
 * Run full matching pipeline on external rows:
 * Standardization -> Structuring -> TopK Recall -> Hard Rule Veto -> Confidence Decision.
 */
export function runBatchMatching(
  stores: MasterStore[],
  rawRows: Record<string, string>[],
  originalHeaders: string[],
  mapping: ColumnMapping,
  options: {
    fileName: string;
    sheetName: string;
    headerRow: number;
    parserBackend: ParserBackend;
    useGps: boolean;
    threshold: number;
  }
): MatchBatch {
  const results: MatchResultRow[] = rawRows.map((rawRow, idx) => {
    const queryAddress = (mapping.addressCol ? rawRow[mapping.addressCol] : '') || '';
    const queryName = (mapping.nameCol ? rawRow[mapping.nameCol] : '') || '';
    const queryProv = (mapping.provCol ? rawRow[mapping.provCol] : '') || '';
    const queryCity = (mapping.cityCol ? rawRow[mapping.cityCol] : '') || '';
    const queryDistrict = (mapping.districtCol ? rawRow[mapping.districtCol] : '') || '';
    const queryLon = mapping.lonCol ? parseNumberOrNull(rawRow[mapping.lonCol]) : null;
    const queryLat = mapping.latCol ? parseNumberOrNull(rawRow[mapping.latCol]) : null;

    const queryStructured = parseChineseAddress(
      queryAddress,
      queryProv,
      queryCity,
      queryDistrict
    );

    const top3 = searchMasterStores(
      stores,
      queryAddress,
      queryName,
      queryStructured,
      queryLon,
      queryLat,
      options.useGps,
      3
    );

    const top1 = top3[0];

    if (!top1 || top1.vectorScore < 0.25) {
      return {
        rowId: `RES-${Date.now()}-${idx + 1}`,
        rowIndex: idx + 1,
        rawRow,
        queryName,
        queryAddress,
        queryProv: queryStructured.prov,
        queryCity: queryStructured.city,
        queryDistrict: queryStructured.district,
        queryLon,
        queryLat,
        queryStructured,
        matchStatus: '未匹配',
        compositeScore: top1 ? top1.compositeScore : 0,
        vectorScore: top1 ? top1.vectorScore : 0,
        noMatch: null,
        roadMatch: null,
        gpsDistanceM: top1?.gpsDistanceM ?? null,
        matchedStoreId: '',
        matchedSourceIds: [],
        matchedStoreName: '',
        matchedStoreAddress: '',
        top3Candidates: top3,
        finalDecision: '',
        confidence: null,
        decisionReason: '无有效召回候选',
        manualLabel: null,
        manualNote: '',
      };
    }

    // Legacy 3-tier status
    const matchStatus: LegacyMatchStatus =
      top1.compositeScore >= 0.82
        ? '匹配'
        : top1.compositeScore >= 0.56
          ? '需复核'
          : '未匹配';

    // Hard rule veto checks (aligned with README §7.1 & §10)
    const districtConflict = Boolean(
      queryStructured.district &&
        top1.district &&
        queryStructured.district !== top1.district
    );
    const noConflict = Boolean(
      queryStructured.no &&
        top1.no &&
        normalizeText(queryStructured.no) !== normalizeText(top1.no)
    );
    const gpsConflict = Boolean(
      options.useGps && top1.gpsDistanceM !== null && top1.gpsDistanceM > 2000
    );
    const unitConflict = Boolean(
      (queryStructured.houseno &&
        top1.houseno &&
        normalizeText(queryStructured.houseno) !== normalizeText(top1.houseno)) ||
        (queryStructured.cellno &&
          top1.cellno &&
          normalizeText(queryStructured.cellno) !== normalizeText(top1.cellno)) ||
        (queryStructured.floorno &&
          top1.floorno &&
          normalizeText(queryStructured.floorno) !== normalizeText(top1.floorno))
    );

    const exactCanonicalMatch =
      normalizeText(queryStructured.canonical_address) ===
        normalizeText(top1.canonicalAddress) ||
      normalizeText(queryAddress) === normalizeText(top1.address);

    // Calibrated confidence probability estimation
    const nameSim = queryName ? bigramCosine(queryName, top1.name) : 0.45;
    let rawConf =
      top1.vectorScore * 0.56 +
      nameSim * 0.24 +
      (top1.roadMatch ? 0.1 : 0) +
      (top1.noMatch ? 0.14 : 0);

    if (options.useGps && top1.gpsDistanceM !== null) {
      if (top1.gpsDistanceM <= 100) rawConf += 0.12;
      else if (top1.gpsDistanceM <= 500) rawConf += 0.05;
      else if (top1.gpsDistanceM > 1500) rawConf -= 0.18;
    }

    if (districtConflict) rawConf *= 0.22;
    if (noConflict) rawConf *= 0.35;
    if (unitConflict) rawConf *= 0.42;
    if (gpsConflict) rawConf *= 0.25;

    const confidence = Number(Math.max(0.01, Math.min(0.996, rawConf)).toFixed(3));

    let finalDecision: FinalDecision = '否';
    let decisionReason = '';

    if (matchStatus === '未匹配') {
      finalDecision = '';
      decisionReason = '召回得分过低，判定层不参与';
    } else if (districtConflict) {
      finalDecision = '否';
      decisionReason = '硬规则:区县冲突';
    } else if (noConflict) {
      finalDecision = '否';
      decisionReason = '硬规则:门牌号冲突';
    } else if (gpsConflict) {
      finalDecision = '否';
      decisionReason = '硬规则:GPS距离>2km';
    } else if (unitConflict) {
      finalDecision = '否';
      decisionReason = '硬规则:楼栋/单元/房号不一致';
    } else if (exactCanonicalMatch) {
      finalDecision = '是';
      decisionReason = '地址完全一致且无硬冲突';
    } else if (confidence >= options.threshold) {
      finalDecision = '是';
      decisionReason =
        top1.gpsDistanceM !== null && top1.gpsDistanceM <= 150
          ? '模型判定同一门店（地址结构与GPS强一致）'
          : '模型判定同一门店（置信度≥阈值）';
    } else {
      finalDecision = '否';
      decisionReason = '模型置信度<阈值';
    }

    return {
      rowId: `RES-${Date.now()}-${idx + 1}`,
      rowIndex: idx + 1,
      rawRow,
      queryName,
      queryAddress,
      queryProv: queryStructured.prov,
      queryCity: queryStructured.city,
      queryDistrict: queryStructured.district,
      queryLon,
      queryLat,
      queryStructured,
      matchStatus,
      compositeScore: top1.compositeScore,
      vectorScore: top1.vectorScore,
      noMatch: top1.noMatch,
      roadMatch: top1.roadMatch,
      gpsDistanceM: top1.gpsDistanceM,
      matchedStoreId: top1.storeId,
      matchedSourceIds: top1.sourceIds,
      matchedStoreName: top1.name,
      matchedStoreAddress: top1.address,
      top3Candidates: top3,
      finalDecision,
      confidence,
      decisionReason,
      manualLabel: null,
      manualNote: '',
    };
  });

  const yesCount = results.filter((r) => r.finalDecision === '是').length;
  const noCount = results.filter((r) => r.finalDecision === '否').length;
  const unmatchedCount = results.filter((r) => r.matchStatus === '未匹配').length;
  const conflictCount = results.filter(
    (r) => r.matchStatus === '匹配' && r.finalDecision === '否'
  ).length;
  const nearThresholdCount = results.filter(
    (r) =>
      r.confidence !== null &&
      Math.abs(r.confidence - options.threshold) <= 0.05
  ).length;

  return {
    id: `BATCH-${Date.now()}`,
    fileName: options.fileName,
    sheetName: options.sheetName,
    headerRow: options.headerRow,
    createdAt: new Date().toISOString(),
    status: 'completed',
    progress: 100,
    parserBackend: options.parserBackend,
    useGps: options.useGps,
    threshold: options.threshold,
    totalRows: results.length,
    yesCount,
    noCount,
    unmatchedCount,
    conflictCount,
    nearThresholdCount,
    originalHeaders,
    results,
  };
}

/**
 * Sample master store CSV matching exact README §3 schema:
 * 省,市,区,id,marketname,address,longitude,latitude,lon_gd,lat_gd,taskid
 */
export const SAMPLE_MASTER_CSV = `省,市,区,id,marketname,address,longitude,latitude,lon_gd,lat_gd,taskid
浙江省,杭州市,余杭区,203658,全家便利店(亲橙里店),浙江省杭州市余杭区文一西路969号亲橙里1楼102室,120.0262,30.2794,120.0262,30.2794,T8801
浙江省,杭州市,余杭区,206026,全家便利店(亲橙里店),浙江省杭州市余杭区文一西路969号亲橙里1楼102室,120.0262,30.2794,120.0262,30.2794,T8892
浙江省,杭州市,余杭区,203891,瑞幸咖啡(阿里巴巴西溪园区店),浙江省杭州市余杭区文一西路969号3号楼1层底商,120.0245,30.2788,120.0245,30.2788,T8804
浙江省,杭州市,余杭区,204102,盒马鲜生(亲橙里购物中心店),浙江省杭州市余杭区文一西路969号亲橙里B1层,120.0264,30.2795,120.0264,30.2795,T8812
浙江省,杭州市,西湖区,205120,联华超市(文三路店),浙江省杭州市西湖区文三路259号昌地火炬大厦1号楼1层,120.1328,30.2775,120.1328,30.2775,T8820
浙江省,杭州市,西湖区,205188,星巴克(黄龙万科中心店),浙江省杭州市西湖区学院路77号黄龙万科中心G座1楼,120.1282,30.2721,120.1282,30.2721,T8825
上海市,上海市,静安区,301105,罗森便利店(南京西路1601号店),上海市静安区南京西路1601号芮欧百货B2层,121.4461,31.2242,121.4461,31.2242,T9101
上海市,上海市,静安区,301142,喜茶(静安大悦城店),上海市静安区西藏北路166号静安大悦城南座3楼302室,121.4718,31.2432,121.4718,31.2432,T9104
上海市,上海市,浦东新区,302210,7-ELEVEN(陆家嘴环路店),上海市浦东新区陆家嘴环路1000号恒生银行大厦1层105室,121.5034,31.2398,121.5034,31.2398,T9120
上海市,上海市,浦东新区,302348,霸王茶姬(正大广场店),上海市浦东新区陆家嘴西路168号正大广场3楼西区,121.4995,31.2369,121.4995,31.2369,T9132
湖北省,武汉市,江汉区,401009,中百罗森(解放大道武广店),湖北省武汉市江汉区解放大道688号武商广场1号楼1层,114.2712,30.5819,114.2712,30.5819,T7201
湖北省,武汉市,江汉区,401087,蜜雪冰城(江汉路步行街店),湖北省武汉市江汉区江汉路129号与花楼街交叉口东北角,114.2895,30.5802,114.2895,30.5802,T7208
湖北省,武汉市,江汉区,401195,良品铺子(菱角湖万达店),湖北省武汉市江汉区唐家墩路5号菱角湖万达广场1楼108室,114.2698,30.6064,114.2698,30.6064,T7219
广东省,深圳市,南山区,501412,美宜佳(科兴科学园店),广东省深圳市南山区科苑路15号科兴科学园B栋2单元1楼,113.9438,22.5482,113.9438,22.5482,T6103
广东省,深圳市,南山区,501498,奈雪的茶(万象天地店),广东省深圳市南山区深南大道9668号万象天地LG层NL108室,113.9554,22.5408,113.9554,22.5408,T6110
广东省,深圳市,福田区,502033,沃尔玛超市(卓悦中心店),广东省深圳市福田区福华一路348号卓悦中心北区B1层,114.0631,22.5364,114.0631,22.5364,T6122
北京市,北京市,朝阳区,601201,便利蜂(国贸三期店),北京市朝阳区建国门外大街1号国贸大厦A座B1层,116.4586,39.9087,116.4586,39.9087,T5102
北京市,北京市,朝阳区,601288,库迪咖啡(三里屯太古里店),北京市朝阳区三里屯路19号太古里南区S2号楼1层,116.4543,39.9351,116.4543,39.9351,T5114
河南省,洛阳市,洛龙区,701552,丹尼斯全日鲜(开元大道店),河南省洛阳市洛龙区开元大道256号宝龙城市广场1栋103室,112.4521,34.6188,112.4521,34.6188,T4106`;

/**
 * Sample external query CSV demonstrating all README §7 inspection scenarios
 */
export const SAMPLE_QUERY_CSV = `外部单号,终端名称,省,市,区,详细地址,高德经度,高德纬度
EXT-001,全家(亲橙里购物中心),浙江省,杭州市,余杭区,浙江省杭州市余杭区文一西路969号亲橙里1楼102室,120.0263,30.2794
EXT-002,瑞幸咖啡西溪园区,浙江省,杭州市,余杭区,杭州市余杭区文一西路969号3号楼1层底商,120.0246,30.2789
EXT-003,联华超市文三店,浙江省,杭州市,西湖区,杭州市西湖区文三路268号昌地火炬大厦1号楼1层,120.1329,30.2775
EXT-004,喜茶静安大悦城,上海市,上海市,黄浦区,上海市黄浦区西藏北路166号静安大悦城南座3楼302室,121.4718,31.2432
EXT-005,美宜佳科兴园B栋,广东省,深圳市,南山区,深圳市南山区科苑路15号科兴科学园B栋3单元1楼,113.9439,22.5482
EXT-006,便利蜂国贸大厦,北京市,北京市,朝阳区,北京市朝阳区建国门外大街1号国贸大厦A座B1层,116.4981,39.9092
EXT-007,蜜雪冰城江汉路,湖北省,武汉市,江汉区,武汉市江汉区江汉路129号与花楼街交叉口东北角,114.2896,30.5801
EXT-008,罗森芮欧店,上海市,上海市,静安区,静安区南京西路1601号芮欧百货负二层,121.4460,31.2243
EXT-009,7-11恒生大厦,上海市,上海市,浦东新区,浦东新区陆家嘴环路1000号恒生银行大厦一楼105室,121.5035,31.2397
EXT-010,良品铺子菱角湖,湖北省,武汉市,江汉区,武汉市江汉区唐家墩路5号万达广场1楼,114.2699,30.6065
EXT-011,丹尼斯宝龙广场店,河南省,洛阳市,洛龙区,洛阳市洛龙区开元大道256号宝龙城市广场1栋103室,112.4520,34.6189
EXT-012,无关联新拓门店,四川省,成都市,锦江区,成都市锦江区红星路三段1号IFS国际金融中心LG1层,104.0812,30.6541`;
