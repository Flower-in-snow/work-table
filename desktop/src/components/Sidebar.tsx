import React from 'react';
import {
  CalendarClock,
  LayoutDashboard,
  Moon,
  PlaySquare,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type { SyncServerState, ThemeMode } from '@workingtable/shared';

export type NavTab = 'overview' | 'deadlines' | 'bilibili' | 'sync';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  syncState: SyncServerState | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: '总览看板', icon: LayoutDashboard },
  { id: 'deadlines', label: '作业与 DDL', icon: CalendarClock },
  { id: 'bilibili', label: 'B 站网课', icon: PlaySquare },
  { id: 'sync', label: '同步与设置', icon: RefreshCw },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  syncState,
  theme,
  onToggleTheme,
}) => {
  const isRunning = Boolean(syncState?.running);

  return (
    <aside className="w-60 h-full shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-col justify-between p-4 overflow-y-auto wt-scroll select-none">
      <div>
        <div className="flex items-center gap-2.5 px-2.5 py-2 mb-6">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
            WT
          </div>
          <div>
            <div className="font-semibold text-sm tracking-tight text-[var(--text-primary)]">
              WorkingTable
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">个人学习工作面板</div>
          </div>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => onSelectTab('sync')}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-muted)] hover:opacity-90 transition-opacity text-left"
          title="点击管理本地同步服务"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
              {isRunning ? '本地同步运行中' : '同步服务已关闭'}
            </span>
          </div>
          {syncState && (
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              :{syncState.port}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] transition-colors"
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {theme === 'dark' ? '深色模式' : '浅色模式'}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">切换</span>
        </button>
      </div>
    </aside>
  );
};
