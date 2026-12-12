import React from 'react';
import { motion } from 'motion/react';
import {
  CalendarClock,
  LayoutDashboard,
  Moon,
  PlaySquare,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type { SyncServerState, ThemeMode } from '@workingtable/shared';
import { LogoMark } from './Illustrations.js';

export type NavTab = 'overview' | 'deadlines' | 'bilibili' | 'sync';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  syncState: SyncServerState | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  disableLogoEntrance?: boolean;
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
  disableLogoEntrance = false,
}) => {
  const isRunning = Boolean(syncState?.running);

  return (
    <aside className="relative z-10 w-60 h-full shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex flex-col justify-between px-4 pb-4 overflow-y-auto wt-scroll select-none transition-colors duration-500">
      <div>
        <div className="wt-titlebar-drag -mx-4 px-6 pt-5 pb-7 flex items-center gap-3">
          <motion.div
            data-splash-anchor="logo"
            className="w-[34px] h-[34px] shrink-0"
            initial={disableLogoEntrance ? false : { rotate: -8, scale: 0.85, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }}
          >
            <LogoMark size={34} className="drop-shadow-[0_4px_10px_rgba(201,100,66,0.3)]" />
          </motion.div>
          <div>
            <div className="leading-none">
              <span
                data-splash-anchor="wordmark"
                className="inline-block wt-title text-[17px] leading-none"
              >
                WorkingTable
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1">个人学习工作面板</div>
          </div>
        </div>

        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors duration-200 ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)]/60'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-soft"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                )}
                <Icon
                  className={`relative w-4 h-4 shrink-0 transition-colors ${
                    active ? 'text-[var(--accent)]' : ''
                  }`}
                />
                <span className="relative">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 pt-4 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => onSelectTab('sync')}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-muted)]/70 transition-colors text-left"
          title="点击管理本地同步服务"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative flex w-2 h-2 shrink-0">
              {isRunning && (
                <span className="absolute inline-flex h-full w-full rounded-full bg-sage-400 wt-breathe" />
              )}
              <span
                className={`relative inline-flex w-2 h-2 rounded-full ${
                  isRunning ? 'bg-sage-500' : 'bg-ink-400'
                }`}
              />
            </span>
            <span className="text-xs text-[var(--text-secondary)] truncate">
              {isRunning ? '本地同步运行中' : '同步服务已关闭'}
            </span>
          </div>
          {syncState && (
            <span className="text-[11px] font-mono text-[var(--text-muted)]">:{syncState.port}</span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]/70 transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <motion.span
              key={theme}
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              transition={{ duration: 0.4 }}
              className="inline-flex"
            >
              {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </motion.span>
            {theme === 'dark' ? '深色模式' : '浅色模式'}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">切换</span>
        </button>
      </div>
    </aside>
  );
};
