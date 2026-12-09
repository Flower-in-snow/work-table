import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { getTaskUrgency, type Task, type TaskUrgency } from '@workingtable/shared';

interface DeadlinesCalendarProps {
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  onCreateOnDate: (isoDueAt: string) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

const CHIP_STYLES: Record<TaskUrgency, string> = {
  overdue: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  urgent: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  soon: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  upcoming: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
  normal: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  none: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200',
  done: 'bg-slate-100 text-slate-400 line-through dark:bg-slate-800 dark:text-slate-500',
};

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DeadlinesCalendar: React.FC<DeadlinesCalendarProps> = ({
  tasks,
  onSelectTask,
  onCreateOnDate,
}) => {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const todayKey = toDateKey(new Date());

  const { cells, tasksByDate, undatedTasks } = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const mondayIndex = (firstDay.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const gridStart = new Date(year, month, 1 - mondayIndex);

    const gridCells: Date[] = [];
    for (let i = 0; i < 42; i += 1) {
      gridCells.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
    }

    const grouped = new Map<string, Task[]>();
    const undated: Task[] = [];
    for (const task of tasks) {
      if (!task.dueAt) {
        undated.push(task);
        continue;
      }
      const d = new Date(task.dueAt);
      if (Number.isNaN(d.getTime())) {
        undated.push(task);
        continue;
      }
      const key = toDateKey(d);
      const list = grouped.get(key) ?? [];
      list.push(task);
      grouped.set(key, list);
    }

    return { cells: gridCells, tasksByDate: grouped, undatedTasks: undated };
  }, [tasks, year, month]);

  const shiftMonth = (delta: number) => {
    setCursor(new Date(year, month + delta, 1));
  };

  const handleQuickCreate = (day: Date) => {
    const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 0);
    onCreateOnDate(due.toISOString());
  };

  return (
    <div data-polish-slot="deadlines-calendar" className="space-y-4">
      <div className="bento-card p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {year} 年 {month + 1} 月
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              title="上个月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
              className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              title="下个月"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-px bg-[var(--border-subtle)] rounded-xl overflow-hidden border border-[var(--border-subtle)]">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="bg-[var(--bg-muted)] py-2 text-center text-xs font-medium text-[var(--text-muted)]"
            >
              周{day}
            </div>
          ))}

          {cells.map((cellDate) => {
            const key = toDateKey(cellDate);
            const inCurrentMonth = cellDate.getMonth() === month;
            const isToday = key === todayKey;
            const dayTasks = tasksByDate.get(key) ?? [];

            return (
              <div
                key={key}
                className={`min-h-[100px] bg-[var(--bg-card)] p-1.5 flex flex-col gap-1 ${
                  inCurrentMonth ? '' : 'opacity-45'
                }`}
              >
                <div className="flex items-center justify-between px-1">
                  <span
                    className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full ${
                      isToday
                        ? 'bg-indigo-600 text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {cellDate.getDate()}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuickCreate(cellDate)}
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-indigo-600 hover:bg-[var(--bg-muted)]"
                    title="在此日期新建任务"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1 overflow-y-auto max-h-20">
                  {dayTasks.map((task) => {
                    const urgency = getTaskUrgency(task);
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => onSelectTask(task)}
                        className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate ${CHIP_STYLES[urgency]}`}
                        title={`${task.title}${task.courseName ? ` (${task.courseName})` : ''}`}
                      >
                        {task.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {undatedTasks.length > 0 && (
        <div className="bento-card p-4 space-y-2">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">
            无截止时间任务 ({undatedTasks.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {undatedTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectTask(task)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium ${CHIP_STYLES[getTaskUrgency(task)]}`}
              >
                {task.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
