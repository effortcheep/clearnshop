import { useState } from 'react';
import { X } from 'lucide-react';
import { BackendConnectionConfig } from '../types/address';

interface BackendConfigModalProps {
  open: boolean;
  config: BackendConnectionConfig;
  onClose: () => void;
  onSave: (next: BackendConnectionConfig) => void;
}

export function BackendConfigModal({
  open,
  config,
  onClose,
  onSave,
}: BackendConfigModalProps) {
  const [draft, setDraft] = useState<BackendConnectionConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (!open) return null;

  const handleTestConnection = async () => {
    const cleanUrl = draft.baseUrl.replace(/\/+$/, '');
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setTestResult({
        ok: false,
        message: '请输入以 http:// 或 https:// 开头的后端服务地址',
      });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`${cleanUrl}${draft.masterQueryPath}`, {
        method: 'GET',
      });
      if (res.ok) {
        setTestResult({
          ok: true,
          message: `连接成功（HTTP ${res.status}），可切换为自定义后端模式`,
        });
      } else {
        setTestResult({
          ok: false,
          message: `服务端响应异常（HTTP ${res.status}），请核对接口路径与 CORS 配置`,
        });
      }
    } catch {
      setTestResult({
        ok: false,
        message: '无法连接到目标地址，请确认 webui.py 已启动且允许跨域请求',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px]">
      <div
        className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="后端接口对接设置"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              后端接口对接配置（cleanshop webui.py）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              可随时切换「本地前端引擎」或对接您已部署的 Python 后端服务
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="px-6 py-5 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-700">运行模式</div>
            <div className="mt-2 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, mode: 'local' }))}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  draft.mode === 'local'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                前端内置比对引擎（免后端即用）
              </button>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, mode: 'remote' }))}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  draft.mode === 'remote'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                对接自定义后端 API
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                后端服务 Base URL
              </label>
              <input
                type="text"
                value={draft.baseUrl}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, baseUrl: e.target.value }))
                }
                placeholder="http://127.0.0.1:8000"
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  总库 CSV 上传路径 (POST)
                </label>
                <input
                  type="text"
                  value={draft.masterUploadPath}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, masterUploadPath: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  外部表比对路径 (POST)
                </label>
                <input
                  type="text"
                  value={draft.batchMatchPath}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, batchMatchPath: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                总库查询健康检查路径 (GET)
              </label>
              <input
                type="text"
                value={draft.masterQueryPath}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, masterQueryPath: e.target.value }))
                }
                className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={testing}
              onClick={handleTestConnection}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {testing ? '检测中...' : '测试后端连通性'}
            </button>
            {testResult && (
              <span
                className={`text-xs ${
                  testResult.ok ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {testResult.message}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              保存配置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
