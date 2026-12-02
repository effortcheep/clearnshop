import { ArrowRight, FileUp, Loader2, Trash2 } from 'lucide-react';
import { MatchBatch } from '../types/address';

interface BatchHistoryViewProps {
  batches: MatchBatch[];
  onOpenBatch: (batchId: string) => void;
  onDeleteBatch: (batchId: string) => void;
  onOpenUploadDrawer: () => void;
}

export function BatchHistoryView({
  batches,
  onOpenBatch,
  onDeleteBatch,
  onOpenUploadDrawer,
}: BatchHistoryViewProps) {
  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--';
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const completedCount = batches.filter((b) => b.status === 'completed').length;
  const processingCount = batches.filter((b) => b.status === 'processing').length;
  const totalProcessedRows = batches.reduce(
    (sum, b) => sum + (b.status === 'completed' ? b.totalRows : 0),
    0
  );
  const totalConflicts = batches.reduce(
    (sum, b) => sum + (b.status === 'completed' ? b.conflictCount : 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            对比数据任务列表
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            上传外部待比对表后将在此处跟踪处理进度，比对完成后点击对应任务即可进入查看与导出结果
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenUploadDrawer}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FileUp className="h-3.5 w-3.5" />
          <span>上传表比对</span>
        </button>
      </div>

      {/* 4-Column Flat Summary Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">全部比对任务</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {batches.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            已完成 {completedCount} 个
          </div>
        </div>

        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">处理中任务</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              processingCount > 0 ? 'text-teal-700' : 'text-slate-400'
            }`}
          >
            {processingCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            后台异步解析与向量召回
          </div>
        </div>

        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">累计已完成比对行数</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalProcessedRows.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            每批均可独立钻取核查与导出
          </div>
        </div>

        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">累计待复核规则冲突</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              totalConflicts > 0 ? 'text-red-700' : 'text-slate-400'
            }`}
          >
            {totalConflicts}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            旧规则「匹配」但终判「否」
          </div>
        </div>
      </section>

      {/* Batches Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {batches.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="text-sm font-medium text-slate-800">暂无对比数据任务</p>
            <p className="mt-1 text-xs text-slate-500">
              点击上方「上传表比对」提交外部 Excel 或 CSV 表，处理完成后即可点进查看结果。
            </p>
            <button
              type="button"
              onClick={onOpenUploadDrawer}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>上传首份待比对表</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                  <th className="py-3 pl-5 pr-3">上传文件名 / 工作表</th>
                  <th className="px-3 py-3 whitespace-nowrap">任务状态</th>
                  <th className="px-3 py-3 whitespace-nowrap">比对参数</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">总条数</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">判是 / 占比</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">判否</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">规则冲突</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">提交时间</th>
                  <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => {
                  const isProcessing = b.status === 'processing';
                  const isFailed = b.status === 'failed';
                  const rate =
                    b.totalRows > 0
                      ? ((b.yesCount / b.totalRows) * 100).toFixed(1)
                      : '0.0';

                  return (
                    <tr
                      key={b.id}
                      onClick={() => {
                        if (b.status === 'completed') onOpenBatch(b.id);
                      }}
                      className={`transition-colors ${
                        b.status === 'completed'
                          ? 'cursor-pointer hover:bg-slate-50'
                          : 'bg-slate-50/30'
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-medium text-slate-900">
                          {b.fileName}
                        </div>
                        <div className="mt-0.5 text-slate-400">
                          Sheet: {b.sheetName} · 表头行 #{b.headerRow}
                        </div>
                      </td>

                      <td className="px-3 py-3.5 whitespace-nowrap">
                        {isProcessing ? (
                          <div className="space-y-1">
                            <div className="inline-flex items-center gap-1.5 font-medium text-teal-700">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span className="font-mono tabular-nums">
                                比对中 {b.progress ?? 0}%
                              </span>
                            </div>
                            <div className="h-1 w-28 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full bg-teal-700 transition-all duration-300"
                                style={{ width: `${b.progress ?? 15}%` }}
                              />
                            </div>
                            {b.statusMessage && (
                              <div className="text-[11px] text-slate-500">
                                {b.statusMessage}
                              </div>
                            )}
                          </div>
                        ) : isFailed ? (
                          <div>
                            <span className="font-medium text-red-700">比对失败</span>
                            {b.statusMessage && (
                              <div className="mt-0.5 text-[11px] text-slate-500 max-w-[200px] truncate">
                                {b.statusMessage}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="font-medium text-emerald-700">已完成</span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {b.parserBackend} · th={b.threshold.toFixed(2)} ·{' '}
                        {b.useGps ? 'GPS开' : 'GPS关'}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                        {b.totalRows}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                        {isProcessing || isFailed ? (
                          <span className="text-slate-400">--</span>
                        ) : (
                          <>
                            <span className="font-semibold text-emerald-700">
                              {b.yesCount}
                            </span>
                            <span className="ml-1 text-slate-400">({rate}%)</span>
                          </>
                        )}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                        {isProcessing || isFailed ? '--' : b.noCount}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                        {isProcessing || isFailed ? (
                          <span className="text-slate-400">--</span>
                        ) : (
                          <span
                            className={
                              b.conflictCount > 0
                                ? 'font-semibold text-red-700'
                                : 'text-slate-400'
                            }
                          >
                            {b.conflictCount}
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTime(b.createdAt)}
                      </td>

                      <td
                        className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-3">
                          {b.status === 'completed' ? (
                            <button
                              type="button"
                              onClick={() => onOpenBatch(b.id)}
                              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-900"
                            >
                              <span>查看结果</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-slate-400">
                              {isProcessing ? '等待完成' : '不可查看'}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label="删除任务"
                            onClick={() => onDeleteBatch(b.id)}
                            className="text-slate-400 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
