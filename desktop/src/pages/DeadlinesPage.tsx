import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  Pencil,
  Plus,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import {
  formatCountdown,
  getEffectiveTaskPriority,
  getTaskUrgency,
  type CreateTaskInput,
  type Task,
  type TaskSource,
  type TaskUrgency,
  type UpdateTaskInput,
} from '@workingtable/shared';
import { DeadlinesCalendar } from '../components/DeadlinesCalendar.js';
import { TaskFormModal } from '../components/TaskFormModal.js';
import { VisualPlaceholder } from '../components/VisualPlaceholder.js';

interface DeadlinesPageProps {
  tasks: Task[];
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onUpdateTask: (id: string, patch: UpdateTaskInput) => Promise<void>;
  onToggleTaskStatus: (id: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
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
    className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  urgent: {
    label: '≤24h · 高优',
    className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  soon: {
    label: '≤48h · 中优',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  },
  upcoming: {
    label: '≤72h · 低优',
    className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  },
  normal: {
    label: '充裕',
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  none: {
    label: '未定 DDL · 需留意',
    className:
      'border border-dashed border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-500/15 dark:text-violet-300',
  },
  done: {
    label: '已完成',
    className: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  },
};

const PRIORITY_BADGE: Record<string, { label: string; className: string }> = {
  high: {
    label: '高优先级',
    className: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300',
  },
  medium: {
    label: '中优先级',
    className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  },
  low: {
    label: '低优先级',
    className: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  },
  undated: {
    label: '待补充 DDL',
    className: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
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
  onCreateTask,
  onUpdateTask,
  onToggleTaskStatus,
  onDeleteTask,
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

  return (
    <div className="h-full min-h-0 flex flex-col gap-4">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            作业与 DDL
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            红/橙/绿紧迫度分级 · 支持手动录入、子任务拆解与月度日历视图。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> 列表
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" /> 日历
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleOpenCreate(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" /> 新建作业
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bento-card p-3 shrink-0 flex flex-wrap items-center gap-2.5">
        <div className="inline-flex rounded-lg bg-[var(--bg-muted)] p-0.5 text-xs">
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
              className={`px-2.5 py-1 rounded-md font-medium ${
                statusFilter === item.id
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | TaskSource)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)]"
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
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)]"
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
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)]"
        >
          <option value="deadline">按截止时间排序</option>
          <option value="priority">按优先级排序</option>
          <option value="updated">按最近更新</option>
        </select>

        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索作业标题或课程..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {undatedPendingCount > 0 && (
        <div className="shrink-0 rounded-xl border border-dashed border-violet-300 bg-violet-50/80 dark:border-violet-500/50 dark:bg-violet-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-violet-800 dark:text-violet-200">
            <AlertCircle className="w-4 h-4 shrink-0 text-violet-600 dark:text-violet-300" />
            <span>
              提醒：当前有 <strong>{undatedPendingCount}</strong> 项未设定截止时间的作业，建议核实或补充 DDL。
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyUndated((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/60 border border-violet-300 dark:border-violet-500/40 text-[11px] font-medium text-violet-700 dark:text-violet-200 hover:opacity-90"
          >
            {onlyUndated ? '显示全部作业' : '仅看未定 DDL'}
          </button>
        </div>
      )}

      {/* Independent Scrollable Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1">
        {viewMode === 'calendar' ? (
          <DeadlinesCalendar
            tasks={filteredTasks}
            onSelectTask={handleOpenEdit}
            onCreateOnDate={(iso) => handleOpenCreate(iso)}
          />
        ) : filteredTasks.length === 0 ? (
          <div className="bento-card p-12 text-center">
            <VisualPlaceholder variant="empty" slot="empty-deadlines" />
            <div className="text-sm font-medium text-[var(--text-primary)]">暂无符合条件的作业</div>
            <p className="text-xs text-[var(--text-muted)] mt-1 mb-4">
              点击右上角「新建作业」录入 DDL，或开启本地同步服务从学习通自动同步。
            </p>
            <button
              type="button"
              onClick={() => handleOpenCreate(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
            >
              <Plus className="w-3.5 h-3.5" /> 立即新建
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const urgency = getTaskUrgency(task);
            const badge = URGENCY_BADGE[urgency];
            const effectivePriority = getEffectiveTaskPriority(task);
            const pBadge = PRIORITY_BADGE[effectivePriority] ?? PRIORITY_BADGE.low;
            const isUndatedPending = task.status !== 'done' && !task.dueAt;
            const countdown = formatCountdown(task.dueAt, task.status);
            const isExpanded = Boolean(expandedTaskIds[task.id]);
            const doneSubtasks = task.subtasks.filter((s) => s.completed).length;

            return (
              <div
                key={task.id}
                data-polish-slot="task-card"
                className={`bento-card p-4 space-y-3 ${
                  isUndatedPending
                    ? 'border-l-4 border-dashed border-l-violet-400 dark:border-l-violet-500'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleTaskStatus(task.id)}
                      className="mt-0.5 text-[var(--text-secondary)] hover:text-indigo-600 shrink-0"
                      title={task.status === 'done' ? '标记为未完成' : '标记为已完成'}
                    >
                      {task.status === 'done' ? (
                        <CheckSquare className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {SOURCE_LABELS[task.source] ?? task.source}
                        </span>
                        {task.courseName && (
                          <span className="px-2 py-0.5 text-[11px] rounded-md bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                            {task.courseName}
                          </span>
                        )}
                        {task.status !== 'done' && (
                          <span
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${pBadge.className}`}
                          >
                            {pBadge.label}
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-sm font-semibold mt-1.5 ${
                          task.status === 'done'
                            ? 'line-through text-[var(--text-muted)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.title}
                      </div>

                      {task.description && (
                        <p className="text-xs text-[var(--text-muted)] mt-1 whitespace-pre-line">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {countdown}
                      </div>
                      {task.dueAt && (
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {new Date(task.dueAt).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {isUndatedPending && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(task)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-violet-400 text-[11px] font-medium text-violet-700 dark:border-violet-500 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-500/15"
                          title="为此任务补充截止时间"
                        >
                          <Clock className="w-3 h-3" /> 补充 DDL
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleExpand(task.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                        title="展开子任务"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        子任务 {doneSubtasks}/{task.subtasks.length}
                      </button>

                      {task.url && (
                        <button
                          type="button"
                          onClick={() => onOpenExternal(task.url!)}
                          className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                          title="打开原页面"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(task)}
                        className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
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
                        className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-rose-500 hover:bg-[var(--bg-muted)]"
                        title="删除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] pl-8 space-y-2">
                    {task.subtasks.length > 0 && (
                      <ul className="space-y-1.5">
                        {task.subtasks.map((sub) => (
                          <li
                            key={sub.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => void onToggleSubtask(sub.id)}
                              className="flex items-center gap-2 text-left min-w-0"
                            >
                              {sub.completed ? (
                                <CheckSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                              )}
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
                              className="p-1 text-[var(--text-muted)] hover:text-rose-500"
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
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddSubtaskSubmit(task.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                      >
                        添加
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          </div>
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
