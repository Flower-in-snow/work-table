import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCountdown,
  getEffectiveTaskPriority,
  getTaskUrgency,
  type ChaoxingAccountStatus,
  type ChaoxingDesktopSyncProgress,
  type CreateTaskInput,
  type Task,
  type TaskSource,
  type TaskUrgency,
  type UpdateTaskInput,
} from '@workingtable/shared';
import { DeadlinesCalendar } from '../components/DeadlinesCalendar.js';
import { TaskFormModal } from '../components/TaskFormModal.js';
import { VisualPlaceholder } from '../components/VisualPlaceholder.js';
import { PageHeader } from '../components/Atmosphere.js';
import { DrawCheck, EASE_GENTLE, staggerChild, staggerParent } from '../components/Motion.js';

export interface ChaoxingSyncBannerNotice {
  tone: 'success' | 'warn' | 'info';
  message: string;
  action?: 'settings' | 'courses' | 'open-chaoxing';
}

interface DeadlinesPageProps {
  tasks: Task[];
  chaoxingStatus: ChaoxingAccountStatus | null;
  chaoxingSyncing: boolean;
  chaoxingSyncProgress: ChaoxingDesktopSyncProgress | null;
  chaoxingSyncNotice: ChaoxingSyncBannerNotice | null;
  onDismissChaoxingNotice: () => void;
  onSyncChaoxingNow: () => void;
  onManageChaoxingCourses: () => void;
  onGoToSyncSettings: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onUpdateTask: (id: string, patch: UpdateTaskInput) => Promise<void>;
  onToggleTaskStatus: (id: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onDeleteCompletedTasks: () => Promise<{ deletedCount: number }>;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string) => Promise<void>;
  onDeleteSubtask: (subtaskId: string) => Promise<void>;
  onOpenExternal: (url: string) => void;
}

const SOURCE_LABELS: Record<string, string> = {
  manual: '手动录入',
  chaoxing: '学习通',
  zhihuishu: '智慧树',
  icourse163: '中国大学 MOOC',
  yuketang: '雨课堂',
  pta: 'PTA',
  other: '其他',
};

const URGENCY_BADGE: Record<TaskUrgency, { label: string; className: string }> = {
  overdue: {
    label: '已逾期 · 高优',
    className: 'bg-brick-100 text-brick-700 dark:bg-brick-500/20 dark:text-brick-300',
  },
  urgent: {
    label: '≤24h · 高优',
    className: 'bg-brick-100 text-brick-700 dark:bg-brick-500/20 dark:text-brick-300',
  },
  soon: {
    label: '≤48h · 中优',
    className: 'bg-ochre-100 text-ochre-700 dark:bg-ochre-500/20 dark:text-ochre-300',
  },
  upcoming: {
    label: '≤72h · 低优',
    className: 'bg-mist-100 text-mist-700 dark:bg-mist-500/20 dark:text-mist-300',
  },
  normal: {
    label: '充裕',
    className: 'bg-sage-100 text-sage-700 dark:bg-sage-500/20 dark:text-sage-300',
  },
  none: {
    label: '未定 DDL · 需留意',
    className:
      'border border-dashed border-lavender-400 bg-lavender-50 text-lavender-700 dark:border-lavender-500 dark:bg-lavender-500/15 dark:text-lavender-300',
  },
  done: {
    label: '已完成',
    className: 'bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400',
  },
};

const PRIORITY_BADGE: Record<string, { label: string; className: string }> = {
  high: {
    label: '高优先级',
    className: 'bg-brick-50 text-brick-600 dark:bg-brick-500/10 dark:text-brick-300',
  },
  medium: {
    label: '中优先级',
    className: 'bg-ochre-50 text-ochre-700 dark:bg-ochre-500/10 dark:text-ochre-300',
  },
  low: {
    label: '低优先级',
    className: 'bg-mist-50 text-mist-700 dark:bg-mist-500/10 dark:text-mist-300',
  },
  undated: {
    label: '待补充 DDL',
    className: 'bg-lavender-50 text-lavender-700 dark:bg-lavender-500/10 dark:text-lavender-300',
  },
};

type SortMode = 'deadline' | 'priority' | 'updated';

const PRIORITY_RANK: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2,
  undated: 3,
};

export const DeadlinesPage: React.FC<DeadlinesPageProps> = ({
  tasks,
  chaoxingStatus,
  chaoxingSyncing,
  chaoxingSyncProgress,
  chaoxingSyncNotice,
  onDismissChaoxingNotice,
  onSyncChaoxingNow,
  onManageChaoxingCourses,
  onGoToSyncSettings,
  onCreateTask,
  onUpdateTask,
  onToggleTaskStatus,
  onDeleteTask,
  onDeleteCompletedTasks,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onOpenExternal,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | TaskSource>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('deadline');
  const [onlyUndated, setOnlyUndated] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [subtaskInputs, setSubtaskInputs] = useState<Record<string, string>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [defaultDueAt, setDefaultDueAt] = useState<string | null>(null);
  const [clearingCompleted, setClearingCompleted] = useState(false);

  const completedCount = useMemo(
    () => tasks.filter((t) => t.status === 'done').length,
    [tasks]
  );

  const undatedPendingCount = useMemo(
    () => tasks.filter((t) => t.status !== 'done' && !t.dueAt).length,
    [tasks]
  );

  const courseOptions = useMemo(() => {
    const set = new Set<string>();
    for (const task of tasks) {
      if (task.courseName.trim()) set.add(task.courseName.trim());
    }
    return Array.from(set).sort();
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((task) => {
      if (onlyUndated && (task.status === 'done' || Boolean(task.dueAt))) return false;
      if (statusFilter === 'pending' && task.status === 'done') return false;
      if (statusFilter === 'done' && task.status !== 'done') return false;
      if (sourceFilter !== 'all' && task.source !== sourceFilter) return false;
      if (courseFilter !== 'all' && task.courseName.trim() !== courseFilter) return false;
      if (q) {
        const hay = `${task.title} ${task.courseName} ${task.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      // Completed items always go after incomplete items unless sorting strictly by updated
      if (sortMode !== 'updated') {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
      }

      if (sortMode === 'updated') {
        return b.updatedAt.localeCompare(a.updatedAt);
      }

      if (sortMode === 'priority') {
        const pa = PRIORITY_RANK[getEffectiveTaskPriority(a)] ?? 9;
        const pb = PRIORITY_RANK[getEffectiveTaskPriority(b)] ?? 9;
        if (pa !== pb) return pa - pb;
      }

      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt && !b.dueAt) return -1;
      if (!a.dueAt && b.dueAt) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [tasks, onlyUndated, statusFilter, sourceFilter, courseFilter, sortMode, searchQuery]);

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleOpenCreate = (presetDueAt: string | null = null) => {
    setEditingTask(null);
    setDefaultDueAt(presetDueAt);
    setModalOpen(true);
  };

  const handleOpenEdit = (task: Task) => {
    setEditingTask(task);
    setDefaultDueAt(null);
    setModalOpen(true);
  };

  const handleAddSubtaskSubmit = async (taskId: string) => {
    const title = (subtaskInputs[taskId] ?? '').trim();
    if (!title) return;
    setSubtaskInputs((prev) => ({ ...prev, [taskId]: '' }));
    await onAddSubtask(taskId, title);
  };

  const handleDeleteCompleted = async () => {
    if (completedCount === 0 || clearingCompleted) return;
    const confirmed = window.confirm(
      `确认一键删除全部 ${completedCount} 项已完成作业吗？\n已删除的学习通已完成作业在后续同步时不会再重复导入。`
    );
    if (!confirmed) return;
    setClearingCompleted(true);
    try {
      const res = await onDeleteCompletedTasks();
      if (res.deletedCount > 0 && statusFilter === 'done') {
        setStatusFilter('all');
      }
    } finally {
      setClearingCompleted(false);
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-4">
      <PageHeader
        eyebrow="Deadlines"
        title="作业与 DDL"
        subtitle="按紧迫度分级排序 · 支持手动录入、子任务拆解与月度日历视图。"
        actions={
          <>
            <div className="wt-seg">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                data-active={viewMode === 'list'}
                className="wt-seg-item"
              >
                <List className="w-3.5 h-3.5" /> 列表
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendar')}
                data-active={viewMode === 'calendar'}
                className="wt-seg-item"
              >
                <Calendar className="w-3.5 h-3.5" /> 日历
              </button>
            </div>

            <button
              type="button"
              onClick={onSyncChaoxingNow}
              disabled={chaoxingSyncing}
              className="wt-btn-secondary"
              title={
                chaoxingStatus?.hasCredentials
                  ? `一键同步已选学习通课程（当前已选 ${chaoxingStatus.selectedCourseKeys.length} 门）`
                  : '前往配置学习通账号以开启桌面端一键同步'
              }
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${chaoxingSyncing ? 'animate-spin' : ''}`}
              />
              {chaoxingSyncing
                ? chaoxingSyncProgress && chaoxingSyncProgress.total > 0
                  ? `同步中 ${chaoxingSyncProgress.current}/${chaoxingSyncProgress.total}`
                  : '同步中...'
                : '同步学习通'}
            </button>

            <button type="button" onClick={() => handleOpenCreate(null)} className="wt-btn-primary">
              <Plus className="w-4 h-4" /> 新建作业
            </button>
          </>
        }
      />

      {/* Filters Toolbar */}
      <div className="bento-card px-3 py-2.5 shrink-0 flex flex-wrap items-center gap-2">
        <div className="wt-seg">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'pending', label: '未完成' },
              { id: 'done', label: '已完成' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              data-active={statusFilter === item.id}
              className="wt-seg-item"
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | TaskSource)}
          className="wt-input !w-auto !rounded-full !py-1.5"
        >
          <option value="all">全部来源</option>
          {Object.entries(SOURCE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="wt-input !w-auto !rounded-full !py-1.5"
        >
          <option value="all">全部课程</option>
          {courseOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="wt-input !w-auto !rounded-full !py-1.5"
        >
          <option value="deadline">按截止时间排序</option>
          <option value="priority">按优先级排序</option>
          <option value="updated">按最近更新</option>
        </select>

        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索作业标题或课程..."
            className="wt-input !rounded-full !py-1.5 pl-8"
          />
        </div>

        {completedCount > 0 && (
          <button
            type="button"
            disabled={clearingCompleted}
            onClick={() => void handleDeleteCompleted()}
            className="wt-btn-secondary wt-btn-sm shrink-0 hover:!border-brick-400 hover:!text-brick-600 dark:hover:!text-brick-300"
            title="一键删除全部已完成作业（已删除的学习通已完成作业后续同步不会重复拉回）"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {clearingCompleted ? '清理中...' : `清理已完成 (${completedCount})`}
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {chaoxingSyncNotice && (
          <motion.div
            key="chaoxing-sync-notice"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="shrink-0 overflow-hidden"
          >
            <div
              className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                chaoxingSyncNotice.tone === 'success'
                  ? 'border-sage-300/70 bg-sage-50/80 text-sage-800 dark:border-sage-500/35 dark:bg-sage-500/10 dark:text-sage-200'
                  : chaoxingSyncNotice.tone === 'warn'
                    ? 'border-brick-300/70 bg-brick-50/80 text-brick-700 dark:border-brick-500/35 dark:bg-brick-500/10 dark:text-brick-200'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              <span className="min-w-0 flex-1">{chaoxingSyncNotice.message}</span>
              <div className="flex items-center gap-2 shrink-0">
                {chaoxingSyncNotice.action === 'settings' && (
                  <button
                    type="button"
                    onClick={onGoToSyncSettings}
                    className="wt-btn-secondary wt-btn-sm"
                  >
                    前往配置账号
                  </button>
                )}
                {chaoxingSyncNotice.action === 'open-chaoxing' && (
                  <button
                    type="button"
                    onClick={() => onOpenExternal('https://i.chaoxing.com')}
                    className="wt-btn-secondary wt-btn-sm"
                  >
                    <ExternalLink className="w-3 h-3" /> 打开学习通验证
                  </button>
                )}
                {(chaoxingSyncNotice.action === 'courses' ||
                  (chaoxingSyncNotice.tone === 'success' && chaoxingStatus?.hasCredentials)) && (
                  <button
                    type="button"
                    onClick={onManageChaoxingCourses}
                    className="wt-btn-secondary wt-btn-sm"
                  >
                    <BookOpen className="w-3 h-3" /> 调整同步课程
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDismissChaoxingNotice}
                  className="wt-icon-btn !p-1"
                  aria-label="关闭同步提示"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {undatedPendingCount > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="shrink-0 overflow-hidden"
          >
            <div className="rounded-2xl border border-dashed border-lavender-300 bg-lavender-50/70 dark:border-lavender-500/40 dark:bg-lavender-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-lavender-800 dark:text-lavender-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-lavender-600 dark:text-lavender-300" />
                <span>
                  提醒：当前有 <strong>{undatedPendingCount}</strong> 项未设定截止时间的作业，建议核实或补充 DDL。
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOnlyUndated((v) => !v)}
                className="wt-btn wt-btn-sm bg-[var(--bg-elevated)] border border-lavender-300 dark:border-lavender-500/40 text-lavender-700 dark:text-lavender-200 hover:border-lavender-400"
              >
                {onlyUndated ? '显示全部作业' : '仅看未定 DDL'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Independent Scrollable Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 -mr-1">
        {viewMode === 'calendar' ? (
          <DeadlinesCalendar
            tasks={filteredTasks}
            onSelectTask={handleOpenEdit}
            onCreateOnDate={(iso) => handleOpenCreate(iso)}
          />
        ) : filteredTasks.length === 0 ? (
          <div className="bento-card px-12 py-14 text-center">
            <VisualPlaceholder variant="empty" slot="empty-deadlines" />
            <div className="wt-title text-lg">暂无符合条件的作业</div>
            <p className="text-xs text-[var(--text-muted)] mt-1.5 mb-5">
              点击右上角「新建作业」录入 DDL，或开启本地同步服务从学习通自动同步。
            </p>
            <button type="button" onClick={() => handleOpenCreate(null)} className="wt-btn-primary">
              <Plus className="w-3.5 h-3.5" /> 立即新建
            </button>
          </div>
        ) : (
          <motion.div
            variants={staggerParent}
            initial="initial"
            animate="animate"
            className="space-y-2.5 pb-2"
          >
            <AnimatePresence initial={false}>
          {filteredTasks.map((task) => {
            const urgency = getTaskUrgency(task);
            const badge = URGENCY_BADGE[urgency];
            const effectivePriority = getEffectiveTaskPriority(task);
            const pBadge = PRIORITY_BADGE[effectivePriority] ?? PRIORITY_BADGE.low;
            const isUndatedPending = task.status !== 'done' && !task.dueAt;
            const countdown = formatCountdown(task.dueAt, task.status);
            const isExpanded = Boolean(expandedTaskIds[task.id]);
            const doneSubtasks = task.subtasks.filter((s) => s.completed).length;
            const isDone = task.status === 'done';

            return (
              <motion.div
                key={task.id}
                layout="position"
                variants={staggerChild}
                exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.2 } }}
                data-polish-slot="task-card"
                className={`group relative bento-card bento-card-hover pl-5 pr-4 py-4 overflow-hidden ${
                  isUndatedPending ? '!border-dashed !border-lavender-300 dark:!border-lavender-500/50' : ''
                } ${isDone ? 'opacity-70' : ''}`}
              >
                <span
                  className={`absolute left-0 top-4 bottom-4 w-[3px] rounded-r-full ${URGENCY_STRIPE[urgency]}`}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleTaskStatus(task.id)}
                      className="mt-0.5 shrink-0"
                      title={isDone ? '标记为未完成' : '标记为已完成'}
                    >
                      <DrawCheck checked={isDone} size={20} />
                    </button>

                    <div className="min-w-0">
                      <div
                        className={`text-[15px] font-medium leading-snug transition-colors ${
                          isDone ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.title}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className={`wt-chip ${badge.className}`}>{badge.label}</span>
                        <span className="wt-chip bg-clay-50 text-clay-700 dark:bg-clay-500/15 dark:text-clay-300">
                          {SOURCE_LABELS[task.source] ?? task.source}
                        </span>
                        {task.courseName && <span className="wt-chip-neutral">{task.courseName}</span>}
                        {!isDone && <span className={`wt-chip ${pBadge.className}`}>{pBadge.label}</span>}
                      </div>

                      {task.description && (
                        <p className="text-xs leading-relaxed text-[var(--text-muted)] mt-2 whitespace-pre-line">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2.5 shrink-0">
                    <div className="text-right">
                      <div
                        className={`wt-title text-[15px] tabular-nums ${
                          urgency === 'overdue' || urgency === 'urgent'
                            ? 'text-brick-600 dark:text-brick-300'
                            : ''
                        }`}
                      >
                        {countdown}
                      </div>
                      {task.dueAt && (
                        <div className="text-[11px] tabular-nums text-[var(--text-muted)] mt-0.5">
                          {new Date(task.dueAt).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      {isUndatedPending && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(task)}
                          className="wt-btn wt-btn-sm border border-dashed border-lavender-400 text-lavender-700 dark:border-lavender-500 dark:text-lavender-300 hover:bg-lavender-50 dark:hover:bg-lavender-500/15 mr-1"
                          title="为此任务补充截止时间"
                        >
                          <Clock className="w-3 h-3" /> 补充 DDL
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleExpand(task.id)}
                        className="wt-btn wt-btn-sm text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                        title="展开子任务"
                      >
                        <motion.span
                          animate={{ rotate: isExpanded ? 90 : 0 }}
                          transition={{ duration: 0.3, ease: EASE_GENTLE }}
                          className="inline-flex"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </motion.span>
                        子任务 {doneSubtasks}/{task.subtasks.length}
                      </button>

                      {task.url && (
                        <button
                          type="button"
                          onClick={() => onOpenExternal(task.url!)}
                          className="wt-icon-btn"
                          title="打开原页面"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(task)}
                        className="wt-icon-btn"
                        title="编辑"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`确认删除任务「${task.title}」吗？`)) {
                            void onDeleteTask(task.id);
                          }
                        }}
                        className="wt-icon-btn hover:!text-brick-500"
                        title="删除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="subtasks"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.35, ease: EASE_GENTLE }}
                      className="overflow-hidden"
                    >
                  <div className="mt-3.5 pt-3.5 border-t border-[var(--border-subtle)] pl-8 space-y-2.5">
                    {task.subtasks.length > 0 && (
                      <ul className="space-y-1">
                        {task.subtasks.map((sub) => (
                          <li
                            key={sub.id}
                            className="group/sub flex items-center justify-between gap-2 text-xs rounded-lg px-1.5 py-1 -mx-1.5 hover:bg-[var(--bg-muted)]/50"
                          >
                            <button
                              type="button"
                              onClick={() => void onToggleSubtask(sub.id)}
                              className="flex items-center gap-2.5 text-left min-w-0"
                            >
                              <DrawCheck checked={sub.completed} size={15} />
                              <span
                                className={
                                  sub.completed
                                    ? 'line-through text-[var(--text-muted)]'
                                    : 'text-[var(--text-primary)]'
                                }
                              >
                                {sub.title}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void onDeleteSubtask(sub.id)}
                              className="p-1 text-[var(--text-muted)] hover:text-brick-500 opacity-0 group-hover/sub:opacity-100 transition-opacity"
                              title="删除子任务"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={subtaskInputs[task.id] ?? ''}
                        onChange={(e) =>
                          setSubtaskInputs((prev) => ({ ...prev, [task.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddSubtaskSubmit(task.id);
                          }
                        }}
                        placeholder="添加子任务，回车确认..."
                        className="wt-input flex-1 !py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddSubtaskSubmit(task.id)}
                        className="wt-btn-secondary wt-btn-sm"
                      >
                        添加
                      </button>
                    </div>
                  </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      <TaskFormModal
        open={modalOpen}
        editingTask={editingTask}
        defaultDueAt={defaultDueAt}
        onClose={() => setModalOpen(false)}
        onCreate={onCreateTask}
        onUpdate={onUpdateTask}
      />
    </div>
  );
};

const URGENCY_STRIPE: Record<TaskUrgency, string> = {
  overdue: 'bg-brick-500',
  urgent: 'bg-brick-500',
  soon: 'bg-ochre-500',
  upcoming: 'bg-mist-500',
  normal: 'bg-sage-500',
  none: 'bg-lavender-400',
  done: 'bg-ink-300 dark:bg-ink-600',
};
