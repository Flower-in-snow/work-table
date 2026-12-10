import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { Activity, ArrowRight, Play } from 'lucide-react';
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
import { DeskIllustration } from '../components/Illustrations.js';
import { AnimatedNumber, DrawCheck, Reveal, staggerChild, staggerParent } from '../components/Motion.js';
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

export const URGENCY_DOT: Record<TaskUrgency, string> = {
  overdue: 'bg-brick-500',
  urgent: 'bg-brick-500',
  soon: 'bg-ochre-500',
  upcoming: 'bg-mist-500',
  normal: 'bg-sage-500',
  none: 'bg-lavender-500',
  done: 'bg-ink-300',
};

function getGreeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return { text: '夜深了', night: true };
  if (h < 11) return { text: '早上好', night: false };
  if (h < 13) return { text: '中午好', night: false };
  if (h < 18) return { text: '下午好', night: false };
  return { text: '晚上好', night: true };
}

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

  const greeting = getGreeting();
  const today = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <div className="h-full min-h-0 flex flex-col gap-5">
      {/* Hero greeting */}
      <div className="shrink-0 flex items-end justify-between gap-6">
        <div className="min-w-0">
          <Reveal>
            <div className="wt-eyebrow">{today}</div>
          </Reveal>
          <Reveal delay={0.08}>
            <h1 className="wt-title text-[34px] leading-[1.15] mt-2">
              {greeting.text}，
              {pendingTasks.length > 0 ? (
                <>
                  今天还有{' '}
                  <span className="text-[var(--accent)] italic">{pendingTasks.length}</span> 项作业
                </>
              ) : (
                '今天一身轻松'
              )}
            </h1>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="text-[13px] text-[var(--text-muted)] mt-2">
              {urgentCount > 0
                ? `其中 ${urgentCount} 项已迫在眉睫，先从最近的那一项开始吧。`
                : activeCourses.length > 0
                  ? `作业节奏从容。还有 ${formatStudyDuration(totalRemainingSec)} 的网课等你继续。`
                  : '一屏聚焦紧迫作业、网课续播进度与本地同步状态。'}
            </p>
          </Reveal>
        </div>
        <div className="hidden md:block w-52 h-32 shrink-0 text-[var(--text-secondary)] -mb-2">
          <DeskIllustration className="w-full h-full" night={greeting.night} />
        </div>
      </div>

      {/* KPI Row */}
      <motion.div
        variants={staggerParent}
        initial="initial"
        animate="animate"
        className="shrink-0 grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <motion.div
          variants={staggerChild}
          data-polish-slot="kpi-deadlines"
          className="bento-card bento-card-hover p-5 flex flex-col justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-ochre-500" />
            <span className="text-xs text-[var(--text-muted)]">待办作业</span>
          </div>
          <div className="my-3 flex items-baseline gap-2.5">
            <AnimatedNumber value={pendingTasks.length} className="wt-title text-[40px] leading-none" />
            {urgentCount > 0 && (
              <span className="wt-chip bg-brick-100 text-brick-700 dark:bg-brick-500/20 dark:text-brick-300">
                {urgentCount} 项紧急
              </span>
            )}
          </div>
          <button type="button" onClick={() => onNavigate('deadlines')} className="wt-link self-start">
            管理全部作业 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>

        <motion.div
          variants={staggerChild}
          data-polish-slot="kpi-bilibili"
          className="bento-card bento-card-hover p-5 flex flex-col justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-mist-500" />
            <span className="text-xs text-[var(--text-muted)]">在追网课</span>
          </div>
          <div className="my-3">
            <AnimatedNumber value={activeCourses.length} className="wt-title text-[40px] leading-none" />
            <div className="text-xs text-[var(--text-muted)] mt-1.5">
              剩余 {formatStudyDuration(totalRemainingSec)}
            </div>
          </div>
          <button type="button" onClick={() => onNavigate('bilibili')} className="wt-link self-start">
            打开网课中心 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>

        <motion.div
          variants={staggerChild}
          data-polish-slot="kpi-sync"
          className="bento-card bento-card-hover p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  syncState?.running ? 'bg-sage-500 wt-breathe' : 'bg-ink-400'
                }`}
              />
              <span className="text-xs text-[var(--text-muted)]">本地同步服务</span>
            </div>
            <ToggleSwitch
              checked={Boolean(syncState?.enabled)}
              disabled={togglingSync || !syncState}
              label="开关本地同步服务"
              onChange={onToggleSync}
            />
          </div>
          <div className="my-3">
            <div className="wt-title text-[22px] leading-none">
              {syncState?.running ? '运行中' : '已关闭'}
            </div>
            <div className="text-[11px] font-mono text-[var(--text-muted)] mt-2">
              http://{syncState?.host ?? '127.0.0.1'}:{syncState?.port ?? 23845}
            </div>
          </div>
          <button type="button" onClick={() => onNavigate('sync')} className="wt-link self-start">
            端口与 Token 设置 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      </motion.div>

      {/* Main Bento Grid */}
      <Reveal delay={0.2} className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Urgent Deadlines */}
        <div
          data-polish-slot="overview-urgent-ddls"
          className="bento-card p-5 flex flex-col min-h-0 gap-3"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h2 className="wt-title text-[17px]">紧迫 DDL 倒计时</h2>
            <button
              type="button"
              onClick={() => onNavigate('deadlines')}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              全部 ({tasks.length})
            </button>
          </div>

          {topDeadlines.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)] px-6">
              暂无待办 DDL，去「作业与 DDL」添加或从学习通同步吧。
            </div>
          ) : (
            <motion.ul
              variants={staggerParent}
              initial="initial"
              animate="animate"
              className="flex-1 min-h-0 overflow-y-auto wt-scroll -mx-2 pr-1"
            >
              {topDeadlines.map((task) => {
                const urgency = getTaskUrgency(task);
                const pressing = urgency === 'overdue' || urgency === 'urgent';
                return (
                  <motion.li
                    key={task.id}
                    variants={staggerChild}
                    className="px-2 py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--bg-muted)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleTaskStatus(task.id)}
                        className="shrink-0"
                        title="完成"
                      >
                        <DrawCheck checked={task.status === 'done'} size={17} />
                      </button>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {task.title}
                        </div>
                        {task.courseName && (
                          <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {task.courseName}
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${URGENCY_DOT[urgency]} ${
                          pressing ? 'wt-breathe' : ''
                        }`}
                      />
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          pressing ? 'text-brick-600 dark:text-brick-300' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatCountdown(task.dueAt, task.status)}
                      </span>
                    </span>
                  </motion.li>
                );
              })}
            </motion.ul>
          )}

          {undatedCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('deadlines')}
              className="shrink-0 w-full text-left px-3.5 py-2.5 rounded-xl border border-dashed border-lavender-300 bg-lavender-50/70 dark:border-lavender-500/40 dark:bg-lavender-500/10 text-[11px] font-medium text-lavender-700 dark:text-lavender-200 hover:bg-lavender-50 dark:hover:bg-lavender-500/15 transition-colors"
            >
              另有 {undatedCount} 项未设定截止时间的作业，点击前往核实 →
            </button>
          )}
        </div>

        {/* Active Bilibili Courses */}
        <div
          data-polish-slot="overview-bilibili-courses"
          className="bento-card p-5 flex flex-col min-h-0 gap-3"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h2 className="wt-title text-[17px]">在追网课与续播</h2>
            <button
              type="button"
              onClick={() => onNavigate('bilibili')}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              管理 ({activeCourses.length})
            </button>
          </div>

          {activeCourses.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-[var(--text-muted)] px-6">
              暂无在追网课，前往「B 站网课」粘贴链接即可导入。
            </div>
          ) : (
            <motion.div
              variants={staggerParent}
              initial="initial"
              animate="animate"
              className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 space-y-2.5"
            >
              {activeCourses.map((course) => {
                const stats = computeCourseStats(course);
                const resumeEp = pickResumeEpisode(course);
                return (
                  <motion.div
                    key={course.id}
                    variants={staggerChild}
                    className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {course.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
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
                          className="wt-btn-primary wt-btn-sm shrink-0"
                        >
                          <Play className="w-3 h-3 fill-current" /> 续播
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div
                        data-polish-slot="progress-bar"
                        className="h-1.5 flex-1 rounded-full bg-[var(--bg-muted)] overflow-hidden"
                      >
                        <div
                          className="wt-progress-fill h-full bg-[var(--accent)] rounded-full"
                          style={{ width: `${stats.percent}%` }}
                        />
                      </div>
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)] w-8 text-right">
                        {stats.percent}%
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </div>
      </Reveal>

      {/* Recent Sync Logs */}
      <Reveal delay={0.28} className="bento-card p-5 shrink-0 h-40 flex flex-col gap-2">
        <div className="shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="wt-title text-[17px]">近期同步动态</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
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
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="wt-chip-neutral font-mono shrink-0">{log.source}</span>
                  <span className="text-[var(--text-primary)] truncate">{log.summary}</span>
                </div>
                <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                  {new Date(log.createdAt).toLocaleTimeString('zh-CN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Reveal>
    </div>
  );
};
