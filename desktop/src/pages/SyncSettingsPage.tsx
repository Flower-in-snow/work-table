import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  AdapterId,
  SyncLogEntry,
  SyncServerState,
  SyncSettings,
} from '@workingtable/shared';
import { ToggleSwitch } from '../components/ToggleSwitch.js';

interface SyncSettingsPageProps {
  settings: SyncSettings | null;
  syncState: SyncServerState | null;
  syncLogs: SyncLogEntry[];
  togglingSync: boolean;
  onToggleSync: (enabled: boolean) => void;
  onUpdatePort: (port: number) => Promise<void>;
  onRegenerateToken: () => Promise<void>;
  onUpdateAdapters: (adapters: Record<AdapterId, boolean>) => Promise<void>;
  onToggleTheme: () => void;
  onExportBackup: () => Promise<{ saved: boolean; filePath?: string }>;
  onImportBackup: () => Promise<{
    imported: boolean;
    tasksImported?: number;
    coursesImported?: number;
    error?: string;
  }>;
}

const ADAPTER_META: Array<{ id: AdapterId; name: string; desc: string; tag: string }> = [
  { id: 'chaoxing', name: '学习通 (Chaoxing)', desc: '浏览课程页自动同步 + 一键拉取待交作业', tag: 'v1 核心' },
  { id: 'bilibili', name: 'B 站网课 (Bilibili)', desc: '白名单视频播放进度实时回传与自动完播', tag: 'v1 核心' },
  { id: 'zhihuishu', name: '智慧树 (Zhihuishu)', desc: '多平台扩展适配器接口已预留', tag: '预留' },
  { id: 'icourse163', name: '中国大学 MOOC', desc: '多平台扩展适配器接口已预留', tag: '预留' },
];

export const SyncSettingsPage: React.FC<SyncSettingsPageProps> = ({
  settings,
  syncState,
  syncLogs,
  togglingSync,
  onToggleSync,
  onUpdatePort,
  onRegenerateToken,
  onUpdateAdapters,
  onToggleTheme,
  onExportBackup,
  onImportBackup,
}) => {
  const [portInput, setPortInput] = useState(String(syncState?.port ?? 23845));
  const [portError, setPortError] = useState<string | null>(null);
  const [savingPort, setSavingPort] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  useEffect(() => {
    if (syncState?.port) {
      setPortInput(String(syncState.port));
    }
  }, [syncState?.port]);

  const handleApplyPort = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(portInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
      setPortError('请输入 1024 - 65535 之间的整数端口');
      return;
    }
    setPortError(null);
    setSavingPort(true);
    try {
      await onUpdatePort(parsed);
    } catch (err) {
      setPortError(err instanceof Error ? err.message : '更新端口失败');
    } finally {
      setSavingPort(false);
    }
  };

  const handleCopyToken = async () => {
    const token = syncState?.token ?? settings?.syncServerToken ?? '';
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = async () => {
    const res = await onExportBackup();
    if (res.saved && res.filePath) {
      setBackupNotice(`已导出备份到：${res.filePath}`);
    }
  };

  const handleImport = async () => {
    const res = await onImportBackup();
    if (res.imported) {
      setBackupNotice(
        `已恢复备份：导入 ${res.tasksImported ?? 0} 条作业，${res.coursesImported ?? 0} 门网课`
      );
    } else if (res.error) {
      setBackupNotice(`导入失败：${res.error}`);
    }
  };

  const token = syncState?.token ?? settings?.syncServerToken ?? '';

  return (
    <div className="h-full min-h-0 flex flex-col gap-3.5">
      <div className="shrink-0">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          同步与设置
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          控制本地 HTTP 同步服务开关、监听端口与鉴权 Token，管理各教学平台适配器开关与数据备份。
        </p>
      </div>

      <div className="shrink-0 grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Local Sync Server Switch & Config */}
        <div className="bento-card p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl ${
                  syncState?.running
                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Server className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    本地同步服务开关
                  </h2>
                  <span
                    className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                      syncState?.running
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {syncState?.running ? '运行中' : '已关闭'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  关闭后将立即释放端口，扩展无法推送数据（托盘菜单也可快速切换）。
                </p>
              </div>
            </div>

            <ToggleSwitch
              checked={Boolean(syncState?.enabled)}
              disabled={togglingSync || !syncState}
              label="本地同步服务开关"
              onChange={onToggleSync}
            />
          </div>

          {syncState?.lastError && (
            <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 rounded-lg">
              {syncState.lastError}
            </div>
          )}

          {/* Endpoint + Port */}
          <form onSubmit={(e) => void handleApplyPort(e)} className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              本地监听地址与端口
            </label>
            <div className="flex items-center gap-2">
              <div className="px-3 py-2 rounded-xl bg-[var(--bg-muted)] text-xs font-mono text-[var(--text-secondary)]">
                http://127.0.0.1
              </div>
              <input
                type="number"
                min={1024}
                max={65535}
                value={portInput}
                onChange={(e) => setPortInput(e.target.value)}
                className="w-28 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={savingPort}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                {savingPort ? '应用中...' : '应用端口'}
              </button>
            </div>
            {portError && <p className="text-xs text-rose-500">{portError}</p>}
          </form>

          {/* Local Token */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <KeyRound className="w-3.5 h-3.5" />
              本地鉴权 Token（复制到浏览器扩展使用）
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] font-mono text-xs text-[var(--text-primary)] truncate">
                {showToken ? token : '•'.repeat(Math.max(16, token.length || 24))}
              </div>
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                title={showToken ? '隐藏 Token' : '显示 Token'}
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" /> 已复制
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> 复制
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void onRegenerateToken()}
                className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                title="重置 Token"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Platform Adapters */}
        <div className="bento-card p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-500" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                平台适配器开关
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                统一数据入口已就绪，可按需开启或停用单个平台同步。
              </p>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {ADAPTER_META.map((item) => {
              const enabled = Boolean(settings?.adapters[item.id]);
              return (
                <div key={item.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--bg-muted)] text-[var(--text-muted)]">
                        {item.tag}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</p>
                  </div>
                  <ToggleSwitch
                    checked={enabled}
                    disabled={!settings}
                    label={`开关 ${item.name}`}
                    onChange={(next) => {
                      if (!settings) return;
                      void onUpdateAdapters({
                        ...settings.adapters,
                        [item.id]: next,
                      });
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Sync Logs (independently scrollable) */}
      <div className="bento-card p-4 flex-1 min-h-0 flex flex-col gap-2.5">
        <div className="shrink-0 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">同步活动日志</h2>
          <span className="text-xs text-[var(--text-muted)]">
            共 {syncLogs.length} 条记录
          </span>
        </div>

        {syncLogs.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
            暂无同步日志。启动本地同步服务后，使用 Chrome/Edge 扩展点击「发送测试同步」即可验证通信。
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="py-2 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-[var(--bg-muted)] font-mono text-[11px] text-[var(--text-secondary)] shrink-0">
                    {log.eventType}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 text-[11px] shrink-0">
                    {log.source}
                  </span>
                  <span className="text-[var(--text-primary)] truncate">{log.summary}</span>
                </div>
                <span className="text-[var(--text-muted)] shrink-0 font-mono">
                  {new Date(log.createdAt).toLocaleString('zh-CN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Appearance & Backup */}
      <div className="bento-card px-4 py-3 shrink-0 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">通用与本地备份</h2>
            <p className="text-xs text-[var(--text-muted)]">
              全局呼出快捷键：
              <code className="font-mono px-1.5 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                {settings?.globalShortcut ?? 'CommandOrControl+Shift+W'}
              </code>
              （关闭窗口自动缩入系统托盘）
            </p>
            {backupNotice && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">{backupNotice}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleTheme}
              className="px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              切换{settings?.theme === 'dark' ? '浅色' : '深色'}主题
            </button>
            <button
              type="button"
              onClick={() => void handleImport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <Upload className="w-3.5 h-3.5" /> 导入 JSON 备份
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90"
            >
              <Download className="w-3.5 h-3.5" /> 导出 JSON 备份
            </button>
          </div>
      </div>
    </div>
  );
};
