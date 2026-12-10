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
import { PageHeader } from '../components/Atmosphere.js';
import { SyncIllustration } from '../components/Illustrations.js';
import { Reveal } from '../components/Motion.js';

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
    <div className="h-full min-h-0 flex flex-col gap-4">
      <PageHeader
        eyebrow="Sync & Settings"
        title="同步与设置"
        subtitle="控制本地 HTTP 同步服务开关、监听端口与鉴权 Token，管理各教学平台适配器开关与数据备份。"
        illustration={<SyncIllustration className="w-full h-full" />}
      />

      <Reveal delay={0.06} className="shrink-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Local Sync Server Switch & Config */}
        <div className="bento-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-2xl ${
                  syncState?.running
                    ? 'bg-sage-50 text-sage-600 dark:bg-sage-500/15 dark:text-sage-300'
                    : 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
                }`}
              >
                <Server className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="wt-title text-[17px]">本地同步服务开关</h2>
                  <span
                    className={`wt-chip ${
                      syncState?.running
                        ? 'bg-sage-100 text-sage-700 dark:bg-sage-500/20 dark:text-sage-300'
                        : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        syncState?.running ? 'bg-sage-500 wt-breathe' : 'bg-ink-400'
                      }`}
                    />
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
            <div className="text-xs text-brick-600 dark:text-brick-300 bg-brick-50 dark:bg-brick-500/10 px-3 py-2 rounded-xl">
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
                className="wt-input !w-28 !text-sm !py-1.5 font-mono tabular-nums"
              />
              <button
                type="submit"
                disabled={savingPort}
                className="wt-btn-primary shrink-0"
              >
                {savingPort ? '应用中...' : '应用端口'}
              </button>
            </div>
            {portError && <p className="text-xs text-brick-500">{portError}</p>}
          </form>

          {/* Local Token */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <KeyRound className="w-3.5 h-3.5" />
              本地鉴权 Token（复制到浏览器扩展使用）
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-mono text-xs text-[var(--text-primary)] truncate">
                {showToken ? token : '•'.repeat(Math.max(16, token.length || 24))}
              </div>
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                className="wt-icon-btn"
                title={showToken ? '隐藏 Token' : '显示 Token'}
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="wt-btn-secondary shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-sage-500" /> 已复制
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
                className="wt-icon-btn"
                title="重置 Token"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Platform Adapters */}
        <div className="bento-card p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)] mt-1 shrink-0" />
            <div>
              <h2 className="wt-title text-[17px]">平台适配器开关</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                统一数据入口已就绪，可按需开启或停用单个平台同步。
              </p>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {ADAPTER_META.map((item) => {
              const enabled = Boolean(settings?.adapters[item.id]);
              return (
                <div
                  key={item.id}
                  className="py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--bg-muted)]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      <span className="wt-chip-neutral">{item.tag}</span>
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
      </Reveal>

      {/* Sync Logs (independently scrollable) */}
      <Reveal delay={0.14} className="bento-card p-5 flex-1 min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex items-center justify-between">
          <h2 className="wt-title text-[17px]">同步活动日志</h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            共 {syncLogs.length} 条记录
          </span>
        </div>

        {syncLogs.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
            暂无同步日志。启动本地同步服务后，使用 Chrome/Edge 扩展点击「发送测试同步」即可验证通信。
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="py-2 px-2 rounded-lg flex items-center justify-between gap-4 text-xs hover:bg-[var(--bg-muted)]/50 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="wt-chip-neutral font-mono shrink-0">{log.eventType}</span>
                  <span className="wt-chip bg-clay-50 text-clay-700 dark:bg-clay-500/15 dark:text-clay-300 shrink-0">
                    {log.source}
                  </span>
                  <span className="text-[var(--text-primary)] truncate">{log.summary}</span>
                </div>
                <span className="text-[var(--text-muted)] shrink-0 font-mono tabular-nums">
                  {new Date(log.createdAt).toLocaleString('zh-CN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </Reveal>

      {/* Appearance & Backup */}
      <Reveal
        delay={0.22}
        className="bento-card px-5 py-4 shrink-0 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="space-y-1">
          <h2 className="wt-title text-[17px]">通用与本地备份</h2>
          <p className="text-xs text-[var(--text-muted)]">
            全局呼出快捷键：
            <code className="font-mono px-1.5 py-0.5 rounded-md bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              {settings?.globalShortcut ?? 'CommandOrControl+Shift+W'}
            </code>
            （关闭窗口自动缩入系统托盘）
          </p>
          {backupNotice && (
            <p className="text-xs text-sage-600 dark:text-sage-400">{backupNotice}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="wt-btn-secondary"
          >
            切换{settings?.theme === 'dark' ? '浅色' : '深色'}主题
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            className="wt-btn-secondary"
          >
            <Upload className="w-3.5 h-3.5" /> 导入 JSON 备份
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="wt-btn-dark"
          >
            <Download className="w-3.5 h-3.5" /> 导出 JSON 备份
          </button>
        </div>
      </Reveal>
    </div>
  );
};
