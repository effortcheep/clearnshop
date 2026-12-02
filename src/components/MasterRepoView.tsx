import { useMemo, useState } from 'react';
import {
  Download,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  MasterImportSummary,
  MasterStore,
  MatchCandidate,
} from '../types/address';
import { downloadCsvFile } from '../utils/fileParser';
import {
  parseChineseAddress,
  searchMasterStores,
} from '../utils/addressEngine';

interface MasterRepoViewProps {
  stores: MasterStore[];
  importHistory: MasterImportSummary[];
  onOpenUploadDrawer: () => void;
}

export function MasterRepoView({
  stores,
  importHistory,
  onOpenUploadDrawer,
}: MasterRepoViewProps) {
  // Table search & cascading region filters
  const [searchText, setSearchText] = useState('');
  const [provFilter, setProvFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Quick vector/address search sandbox
  const [sandboxAddr, setSandboxAddr] = useState('');
  const [sandboxResults, setSandboxResults] = useState<MatchCandidate[] | null>(
    null
  );

  const provinces = useMemo(
    () => Array.from(new Set(stores.map((s) => s.prov).filter(Boolean))).sort(),
    [stores]
  );

  const cities = useMemo(
    () =>
      Array.from(
        new Set(
          stores
            .filter((s) => provFilter === 'all' || s.prov === provFilter)
            .map((s) => s.city)
            .filter(Boolean)
        )
      ).sort(),
    [stores, provFilter]
  );

  const districts = useMemo(
    () =>
      Array.from(
        new Set(
          stores
            .filter(
              (s) =>
                (provFilter === 'all' || s.prov === provFilter) &&
                (cityFilter === 'all' || s.city === cityFilter)
            )
            .map((s) => s.district)
            .filter(Boolean)
        )
      ).sort(),
    [stores, provFilter, cityFilter]
  );

  const filteredStores = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return stores.filter((s) => {
      if (provFilter !== 'all' && s.prov !== provFilter) return false;
      if (cityFilter !== 'all' && s.city !== cityFilter) return false;
      if (districtFilter !== 'all' && s.district !== districtFilter) return false;
      if (q) {
        const hay =
          `${s.id} ${s.source_ids.join(' ')} ${s.name} ${s.address} ${s.canonical_address} ${s.road} ${s.poi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stores, provFilter, cityFilter, districtFilter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filteredStores.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStores = filteredStores.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const structuredCoverage = useMemo(() => {
    if (stores.length === 0) return 0;
    const withFields = stores.filter((s) => s.road || s.poi || s.no).length;
    return Number(((withFields / stores.length) * 100).toFixed(1));
  }, [stores]);

  const handleExportMaster = () => {
    const headers = [
      '去重主键ID',
      '源门店ID列表',
      '省',
      '市',
      '区',
      '门店名称',
      '原始地址',
      '规范地址(canonical_address)',
      '道路(road)',
      '门牌号(no)',
      'POI',
      '楼栋(houseno)',
      '单元(cellno)',
      '楼层房号(floorno)',
      '交叉路口(intersection)',
      '方位距离(distance)',
      '经度(lon)',
      '纬度(lat)',
      '任务ID列表',
    ];
    const rows = filteredStores.map((s) => [
      s.id,
      s.source_ids.join(';'),
      s.prov,
      s.city,
      s.district,
      s.name,
      s.address,
      s.canonical_address,
      s.road,
      s.no,
      s.poi,
      s.houseno,
      s.cellno,
      s.floorno,
      s.intersection,
      s.distance,
      s.lon ?? '',
      s.lat ?? '',
      s.taskids.join(';'),
    ]);
    downloadCsvFile('cleanshop_总库导出.csv', headers, rows);
  };

  const handleSandboxSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxAddr.trim()) {
      setSandboxResults(null);
      return;
    }
    const structured = parseChineseAddress(sandboxAddr);
    const candidates = searchMasterStores(
      stores,
      sandboxAddr,
      '',
      structured,
      null,
      null,
      false,
      5
    );
    setSandboxResults(candidates);
  };

  const latestImport = importHistory[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            系统总库表管理（data.csv）
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            基准门店地址总库，按「门店名称 + 地址」归一化去重，支持省市区筛选与结构化字段检索
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportMaster}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出当前筛选 ({filteredStores.length})</span>
          </button>
          <button
            type="button"
            onClick={onOpenUploadDrawer}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>上传更新总库 CSV</span>
          </button>
        </div>
      </div>

      {/* Flat 4-Column Master Stats Strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">去重后唯一门店数</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {stores.length.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            主键按「门店名称 + 地址」稳定生成
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">覆盖行政区划</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {provinces.length} 省 / {new Set(stores.map((s) => s.city).filter(Boolean)).size} 市
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            用于比对阶段的省市区标量预过滤
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">地址结构化覆盖率</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-teal-700 tabular-nums">
            {structuredCoverage.toFixed(1)}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            含 road / no / poi / houseno / intersection
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">最近入库记录</div>
          <div className="mt-2 text-sm font-semibold text-slate-900 truncate">
            {latestImport ? latestImport.fileName : '内置基准演示库'}
          </div>
          <div className="mt-1.5 font-mono text-xs text-slate-500 tabular-nums">
            {latestImport
              ? `${latestImport.mode === 'merge' ? '增量合并' : '全量重建'} · 合并重复 ${latestImport.mergedDuplicates} 条`
              : '点击右上角按钮上传 CSV 更新'}
          </div>
        </div>
      </section>

      {/* Single Address Recall Test Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              单条地址召回测试（Top5 候选）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              输入任意门店地址快速验证当前总库中的召回结果与规范化结构字段
            </p>
          </div>
          {sandboxResults && (
            <button
              type="button"
              onClick={() => {
                setSandboxAddr('');
                setSandboxResults(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              清空测试结果
            </button>
          )}
        </div>

        <form onSubmit={handleSandboxSearch} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={sandboxAddr}
            onChange={(e) => setSandboxAddr(e.target.value)}
            placeholder="例如：浙江省杭州市余杭区文一西路969号亲橙里"
            className="flex-1 min-w-[260px] rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            检索总库候选
          </button>
        </form>

        {sandboxResults && (
          <div className="mt-4 overflow-x-auto border-t border-slate-100 pt-3">
            {sandboxResults.length === 0 ? (
              <p className="text-xs text-slate-500">未召回相似门店。</p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">排名</th>
                    <th className="px-2 py-2">去重主键ID</th>
                    <th className="px-2 py-2">门店名称</th>
                    <th className="px-2 py-2">规范地址 (canonical_address)</th>
                    <th className="px-2 py-2">路名 / 门牌</th>
                    <th className="py-2 pl-2 text-right">向量相似度</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sandboxResults.map((cand, idx) => (
                    <tr key={cand.storeId}>
                      <td className="py-2 pr-3 font-mono text-slate-400 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="px-2 py-2 font-mono text-slate-600 tabular-nums">
                        {cand.storeId}
                      </td>
                      <td className="px-2 py-2 font-medium text-slate-900">
                        {cand.name}
                      </td>
                      <td className="px-2 py-2 text-slate-700">
                        {cand.canonicalAddress}
                      </td>
                      <td className="px-2 py-2 text-slate-600">
                        {cand.road || '--'} {cand.no}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono font-semibold text-teal-700 tabular-nums">
                        {cand.vectorScore.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {/* Master Repository Data Grid */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="搜索门店名称、地址、去重主键 ID、源 ID 或道路..."
              className="w-full rounded-md border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              aria-label="按省份筛选"
              value={provFilter}
              onChange={(e) => {
                setProvFilter(e.target.value);
                setCityFilter('all');
                setDistrictFilter('all');
                setPage(1);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">全部省份</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="按城市筛选"
              value={cityFilter}
              onChange={(e) => {
                setCityFilter(e.target.value);
                setDistrictFilter('all');
                setPage(1);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">全部城市</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="按区县筛选"
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">全部区县</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">去重主键 / 源ID</th>
                <th className="px-3 py-3 whitespace-nowrap">门店名称</th>
                <th className="px-3 py-3 whitespace-nowrap">行政区划</th>
                <th className="px-3 py-3">原始地址 & 规范地址</th>
                <th className="px-3 py-3 whitespace-nowrap">结构化字段（路/号/POI/户室）</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">GCJ02 坐标</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageStores.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/80">
                  <td className="py-3 pl-5 pr-3 font-mono tabular-nums whitespace-nowrap">
                    <div className="font-medium text-slate-900">{st.id}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      源: {st.source_ids.join(', ')}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-medium text-slate-900 whitespace-nowrap">
                    {st.name}
                  </td>
                  <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                    {[st.prov, st.city, st.district].filter(Boolean).join(' / ') || '--'}
                  </td>
                  <td className="px-3 py-3 max-w-[340px]">
                    <div className="text-slate-800 truncate" title={st.address}>
                      {st.address}
                    </div>
                    <div
                      className="mt-0.5 text-[11px] text-slate-400 truncate"
                      title={st.canonical_address}
                    >
                      规范: {st.canonical_address}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>{st.road || '无路名'}</span>
                      <span className="text-slate-300">·</span>
                      <span>{st.no || '无门牌'}</span>
                      {st.poi && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-teal-700">{st.poi}</span>
                        </>
                      )}
                      {(st.houseno || st.cellno || st.floorno) && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>{[st.houseno, st.cellno, st.floorno].filter(Boolean).join(' ')}</span>
                        </>
                      )}
                      {(st.intersection || st.distance) && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            {[st.intersection ? `${st.intersection}口` : '', st.distance]
                              .filter(Boolean)
                              .join(' ')}
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                    {st.lon !== null && st.lat !== null
                      ? `${st.lon.toFixed(4)}, ${st.lat.toFixed(4)}`
                      : '--'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span className="font-mono tabular-nums">
            共 {filteredStores.length} 家门店 · 第 {currentPage}/{totalPages} 页
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
