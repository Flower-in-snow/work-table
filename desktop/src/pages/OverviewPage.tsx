import React, { useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CheckSquare,
  Play,
  PlaySquare,
  Server,
  Square,
} from 'lucide-react';
import {
  buildBilibiliResumeUrl,
  formatCountdown,
  formatStudyDuration,
  getTaskUrgency,
  type BilibiliCourse,
  type SyncLogEntry,
  type SyncServerState,
  type Task,
  type TaskUrgency,
} from '@workingtable/shared';
import type { NavTab } from '../components/Sidebar.js';
import { ToggleSwitch } from '../components/ToggleSwitch.js';
import { computeCourseStats, pickResumeEpisode } from './BilibiliPage.js';

interface OverviewPageProps {
  syncState: SyncServerState | null;
  syncLogs: SyncLogEntry[];
  tasks: Task[];
  bilibiliCourses: BilibiliCourse[];
  togglingSync: boolean;
  onToggleSync: (enabled: boolean) => void;
  onToggleTaskStatus: (id: string) => Promise<void>;
  onOpenExternal: (url: string) => void;
  onNavigate: (tab: NavTab) => void;
}

const URGENCY_DOT: Record<TaskUrgency, string> = {
  overdue: 'bg-rose-500',
  urgent: 'bg-rose-500',
  soon: 'bg-amber-500',
  upcoming: 'bg-sky-500',
  normal: 'bg-emerald-500',
  none: 'bg-violet-500',
  done: 'bg-slate-300',
};

export const OverviewPage: React.FC<OverviewPageProps> = ({
  syncState,
  syncLogs,
  tasks,
  bilibiliCourses,
  togglingSync,
  onToggleSync,
  onToggleTaskStatus,
  onOpenExternal,
  onNavigate,
}) => {
  const { pendingTasks, urgentCount, undatedCount, topDeadlines } = useMemo(() => {
    const pending = tasks.filter((t) => t.status !== 'done');
    const urgent = pending.filter((t) => {
      const u = getTaskUrgency(t);
      return u === 'overdue' || u === 'urgent';
    });
    const datedPending = pending.filter((t) => Boolean(t.dueAt));
    const undatedPending = pending.filter((t) => !t.dueAt);
    const sorted = [...datedPending].sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
    return {
      pendingTasks: pending,
      urgentCount: urgent.length,
      undatedCount: undatedPending.length,
      topDeadlines: sorted.slice(0, 20),
    };
  }, [tasks]);

  const { activeCourses, totalRemainingSec } = useMemo(() => {
    const active = bilibiliCourses.filter((c) => !c.archived);
    let rem = 0;
    for (const c of active) {
      rem += computeCourseStats(c).remainingSec;
    }
    return { activeCourses: active, totalRemainingSec: rem };
  }, [bilibiliCourses]);

  return (
    <div className="h-full min-h-0 flex flex-col gap-4">
      <div className="shrink-0">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          总览看板
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          一屏聚焦紧迫作业 Deadline、B 站网课续播进度与本地同步服务状态。
        </p>
      </div>

      {/* Top KPI Row */}
      <div className="shrink-0 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div data-polish-slot="kpi-deadlines" className="bento-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-muted)]">待办作业 DDL</span>
            <CalendarClock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="my-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-[var(--text-primary)]">
              {pendingTasks.length}
            </span>
            {urgentCount > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                {urgentCount} 项紧急/已逾期
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('deadlines')}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            管理全部作业 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div data-polish-slot="kpi-bilibili" className="bento-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-muted)]">在追 B 站网课</span>
            <PlaySquare className="w-4 h-4 text-sky-500" />
          </div>
          <div className="my-3">
            <div className="text-3xl font-bold text-[var(--text-primary)]">
              {activeCourses.length}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              总剩余学时：{formatStudyDuration(totalRemainingSec)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('bilibili')}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            打开网课中心 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div data-polish-slot="kpi-sync" className="bento-card p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-500" />
              <span className="text-xs font-medium text-[var(--text-muted)]">本地同步服务</span>
            </div>
            <ToggleSwitch
              checked={Boolean(syncState?.enabled)}
              disabled={togglingSync || !syncState}
              label="开关本地同步服务"
              onChange={onToggleSync}
            />
          </div>
          <div className="my-3">
            <div className="text-base font-semibold text-[var(--text-primary)]">
              {syncState?.running ? '运行中' : '已关闭'}
            </div>
            <div className="text-xs font-mono text-[var(--text-muted)] mt-1">
              http://{syncState?.host ?? '127.0.0.1'}:{syncState?.port ?? 23845}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            端口与 Token 设置 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Bento Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Urgent Deadlines */}
        <div
          data-polish-slot="overview-urgent-ddls"
          className="bento-card p-4 flex flex-col min-h-0 gap-2.5"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">紧迫 DDL 倒计时</h2>
            <button
              type="button"
              onClick={() => onNavigate('deadlines')}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              全部 ({tasks.length})
            </button>
          </div>

          {topDeadlines.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
              暂无待办 DDL，去「作业与 DDL」添加或从学习通同步吧。
            </div>
          ) : (
            <ul className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
              {topDeadlines.map((task) => {
                const urgency = getTaskUrgency(task);
                return (
                  <li key={task.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleTaskStatus(task.id)}
                        className="text-[var(--text-secondary)] hover:text-indigo-600 shrink-0"
                        title="完成"
                      >
                        {task.status === 'done' ? (
                          <CheckSquare className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${URGENCY_DOT[urgency]}`} />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {task.title}
                        </div>
                        {task.courseName && (
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {task.courseName}
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
                      {formatCountdown(task.dueAt, task.status)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {undatedCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('deadlines')}
              className="shrink-0 w-full text-left px-3 py-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/70 dark:border-violet-500/40 dark:bg-violet-500/10 text-[11px] font-medium text-violet-700 dark:text-violet-200 hover:opacity-90"
            >
              另有 {undatedCount} 项未设定截止时间的作业，点击前往核实 →
            </button>
          )}
        </div>

        {/* Active Bilibili Courses */}
        <div
          data-polish-slot="overview-bilibili-courses"
          className="bento-card p-4 flex flex-col min-h-0 gap-2.5"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">在追网课与续播</h2>
            <button
              type="button"
              onClick={() => onNavigate('bilibili')}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              管理 ({activeCourses.length})
            </button>
          </div>

          {activeCourses.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
              暂无在追网课，前往「B 站网课」粘贴链接即可导入。
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 space-y-2.5">
              {activeCourses.map((course) => {
                const stats = computeCourseStats(course);
                const resumeEp = pickResumeEpisode(course);
                return (
                  <div
                    key={course.id}
                    className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {course.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {stats.completedCount}/{stats.totalCount} 集 · 剩余{' '}
                          {formatStudyDuration(stats.remainingSec)}
                        </div>
                      </div>
                      {resumeEp && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenExternal(
                              buildBilibiliResumeUrl(
                                resumeEp.bvid,
                                resumeEp.pageNumber,
                                resumeEp.watchedSec
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-medium hover:bg-indigo-700 shrink-0"
                        >
                          <Play className="w-3 h-3" /> 续播
                        </button>
                      )}
                    </div>

                    <div
                      data-polish-slot="progress-bar"
                      className="h-1.5 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden"
                    >
                      <div
                        className="h-full bg-indigo-600 rounded-full"
                        style={{ width: `${stats.percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>

      {/* Recent Sync Logs */}
      <div className="bento-card p-4 shrink-0 h-40 flex flex-col gap-2">
        <div className="shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">近期同步动态</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            查看全部
          </button>
        </div>

        {syncLogs.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
            暂无同步记录。打开浏览器扩展点击「发送测试同步」即可在此看到实时入库日志。
          </div>
        ) : (
          <ul className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
            {syncLogs.slice(0, 20).map((log) => (
              <li key={log.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-[var(--bg-muted)] font-mono text-[11px] text-[var(--text-secondary)] shrink-0">
                    {log.source}
                  </span>
                  <span className="text-[var(--text-primary)] truncate">{log.summary}</span>
                </div>
                <span className="text-[var(--text-muted)] shrink-0">
                  {new Date(log.createdAt).toLocaleTimeString('zh-CN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
