import { ColumnMapping, ParsedSheet, ParsedWorkbook } from '../types/address';

/**
 * Decode bytes as UTF-8 first; if invalid UTF-8 sequences exist (typical for
 * Windows GBK/GB18030 Chinese CSV exports), automatically fall back to gb18030.
 */
export function decodeCsvBuffer(buffer: ArrayBuffer): string {
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true });
    return utf8.decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    try {
      const gbk = new TextDecoder('gb18030');
      return gbk.decode(buffer).replace(/^\uFEFF/, '');
    } catch {
      return new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
    }
  }
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, embedded commas,
 * doubled quotes, and CRLF/LF newlines.
 */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持原生 XLSX 解压，请先另存为 CSV 后上传');
  }
  const stream = new Blob([compressed as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function unzipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const files = new Map<string, Uint8Array>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('无法解析 XLSX 文件结构，请确认文件未加密且格式完整');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let idx = 0; idx < totalEntries; idx++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (
      !name.startsWith('xl/') ||
      (!name.endsWith('.xml') && !name.endsWith('.rels'))
    ) {
      continue;
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      files.set(name, rawSlice);
    } else if (compressionMethod === 8) {
      files.set(name, await inflateRaw(rawSlice));
    }
  }

  return files;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseWorksheetXml(xmlText: string, sharedStrings: string[]): string[][] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const result: string[][] = [];

  for (const rowNode of rowNodes) {
    const cellNodes = Array.from(rowNode.getElementsByTagName('c'));
    const rowArr: string[] = [];

    for (const cell of cellNodes) {
      const ref = cell.getAttribute('r') ?? '';
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
      const cellType = cell.getAttribute('t');
      let value = '';

      if (cellType === 's') {
        const vNode = cell.getElementsByTagName('v')[0];
        const idx = Number(vNode?.textContent ?? -1);
        value = Number.isFinite(idx) && idx >= 0 ? (sharedStrings[idx] ?? '') : '';
      } else if (cellType === 'inlineStr') {
        const tNodes = Array.from(cell.getElementsByTagName('t'));
        value = tNodes.map((n) => n.textContent ?? '').join('');
      } else {
        const vNode = cell.getElementsByTagName('v')[0];
        value = vNode?.textContent ?? '';
      }

      while (rowArr.length < colIdx) rowArr.push('');
      rowArr[colIdx] = value.trim();
    }

    if (rowArr.some((v) => v !== '')) {
      result.push(rowArr);
    }
  }

  return result;
}

export async function parseXlsxBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ParsedWorkbook> {
  const entries = await unzipEntries(buffer);
  const decoder = new TextDecoder('utf-8');

  // Parse shared strings
  const sharedStrings: string[] = [];
  const ssBytes = entries.get('xl/sharedStrings.xml');
  if (ssBytes) {
    const ssDoc = new DOMParser().parseFromString(
      decoder.decode(ssBytes),
      'application/xml'
    );
    const siNodes = Array.from(ssDoc.getElementsByTagName('si'));
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName('t'));
      sharedStrings.push(tNodes.map((t) => t.textContent ?? '').join(''));
    }
  }

  // Parse workbook sheet list & relationships
  const relMap = new Map<string, string>();
  const relBytes = entries.get('xl/_rels/workbook.xml.rels');
  if (relBytes) {
    const relDoc = new DOMParser().parseFromString(
      decoder.decode(relBytes),
      'application/xml'
    );
    for (const rel of Array.from(relDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relMap.set(id, target.replace(/^\//, '').replace(/^xl\//, ''));
      }
    }
  }

  const sheets: ParsedSheet[] = [];
  const wbBytes = entries.get('xl/workbook.xml');
  if (wbBytes) {
    const wbDoc = new DOMParser().parseFromString(
      decoder.decode(wbBytes),
      'application/xml'
    );
    const sheetNodes = Array.from(wbDoc.getElementsByTagName('sheet'));
    for (let i = 0; i < sheetNodes.length; i++) {
      const node = sheetNodes[i];
      const sheetName = node.getAttribute('name') || `Sheet${i + 1}`;
      const rId =
        node.getAttribute('r:id') ||
        node.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'id'
        );
      const target = (rId && relMap.get(rId)) || `worksheets/sheet${i + 1}.xml`;
      const sheetBytes = entries.get(`xl/${target}`);
      if (sheetBytes) {
        const rows = parseWorksheetXml(decoder.decode(sheetBytes), sharedStrings);
        sheets.push({ name: sheetName, rows });
      }
    }
  }

  if (sheets.length === 0) {
    const fallback = entries.get('xl/worksheets/sheet1.xml');
    if (fallback) {
      sheets.push({
        name: 'Sheet1',
        rows: parseWorksheetXml(decoder.decode(fallback), sharedStrings),
      });
    }
  }

  if (sheets.length === 0) {
    throw new Error('未能从 XLSX 文件中读取到有效工作表');
  }

  return { fileName, sheets };
}

export async function parseUploadedTableFile(file: File): Promise<ParsedWorkbook> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.xlsx')) {
    return parseXlsxBuffer(buffer, file.name);
  }

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = decodeCsvBuffer(buffer);
    const rows = parseCsvText(text);
    return {
      fileName: file.name,
      sheets: [{ name: 'CSV数据表', rows }],
    };
  }

  throw new Error('仅支持 .csv 或 .xlsx 格式表格文件');
}

const ADDRESS_ALIASES = [
  '详细地址',
  '客户地址',
  '门店地址',
  '标准地址',
  '地址',
  'address',
  'addr',
  'full_address',
];

const NAME_ALIASES = [
  '终端名称',
  '客户名称',
  '门店名称',
  '门店名',
  '店铺名称',
  'marketname',
  'store_name',
  'name',
];

const PROV_ALIASES = ['省', '省份', '省市', 'prov', 'province'];
const CITY_ALIASES = ['市', '城市', '地市', 'city'];
const DISTRICT_ALIASES = ['区', '区县', '县区', 'district', 'county'];
const LON_ALIASES = ['高德经度', 'lon_gd', '经度', 'longitude', 'lng', 'lon'];
const LAT_ALIASES = ['高德纬度', 'lat_gd', '纬度', 'latitude', 'lat'];

function findMatchingHeader(headers: string[], aliases: string[]): string {
  const lowerHeaders = headers.map((h) => h.trim().toLowerCase());
  for (const alias of aliases) {
    const idx = lowerHeaders.indexOf(alias.toLowerCase());
    if (idx !== -1) return headers[idx];
  }
  for (const alias of aliases) {
    const idx = lowerHeaders.findIndex((h) => h.includes(alias.toLowerCase()));
    if (idx !== -1) return headers[idx];
  }
  return '';
}

export function autoDetectColumns(headers: string[]): ColumnMapping {
  return {
    addressCol: findMatchingHeader(headers, ADDRESS_ALIASES),
    nameCol: findMatchingHeader(headers, NAME_ALIASES),
    provCol: findMatchingHeader(headers, PROV_ALIASES),
    cityCol: findMatchingHeader(headers, CITY_ALIASES),
    districtCol: findMatchingHeader(headers, DISTRICT_ALIASES),
    lonCol: findMatchingHeader(headers, LON_ALIASES),
    latCol: findMatchingHeader(headers, LAT_ALIASES),
  };
}

export function extractRecordsFromSheet(
  sheet: ParsedSheet,
  headerRowOneBased: number
): { headers: string[]; records: Record<string, string>[] } {
  const headerIdx = Math.max(0, headerRowOneBased - 1);
  const rawHeaders = sheet.rows[headerIdx] ?? [];
  const headers = rawHeaders.map((h, i) => (h.trim() ? h.trim() : `列${i + 1}`));
  const records: Record<string, string>[] = [];

  for (let r = headerIdx + 1; r < sheet.rows.length; r++) {
    const cells = sheet.rows[r];
    if (!cells || cells.every((c) => !c.trim())) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? '').trim();
    });
    records.push(obj);
  }

  return { headers, records };
}

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function downloadCsvFile(
  fileName: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
