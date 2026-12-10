import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { getTaskUrgency, type Task, type TaskUrgency } from '@workingtable/shared';
import { EASE_GENTLE } from './Motion.js';

interface DeadlinesCalendarProps {
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  onCreateOnDate: (isoDueAt: string) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

const MONTH_SLIDE_VARIANTS = {
  initial: (dir: number) => ({ opacity: 0, x: dir * 36 }),
  animate: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * -36 }),
};

const CHIP_STYLES: Record<TaskUrgency, string> = {
  overdue: 'bg-brick-100 text-brick-800 dark:bg-brick-500/20 dark:text-brick-200',
  urgent: 'bg-brick-100 text-brick-800 dark:bg-brick-500/20 dark:text-brick-200',
  soon: 'bg-ochre-100 text-ochre-800 dark:bg-ochre-500/20 dark:text-ochre-200',
  upcoming: 'bg-mist-100 text-mist-800 dark:bg-mist-500/20 dark:text-mist-200',
  normal: 'bg-sage-100 text-sage-800 dark:bg-sage-500/20 dark:text-sage-200',
  none: 'bg-lavender-100 text-lavender-800 dark:bg-lavender-500/20 dark:text-lavender-200',
  done: 'bg-ink-100 text-ink-400 line-through dark:bg-ink-800 dark:text-ink-500',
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
  const [direction, setDirection] = useState(0);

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
    setDirection(delta);
    setCursor(new Date(year, month + delta, 1));
  };

  const handleQuickCreate = (day: Date) => {
    const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 0);
    onCreateOnDate(due.toISOString());
  };

  return (
    <div data-polish-slot="deadlines-calendar" className="space-y-4 pb-2">
      <div className="bento-card p-5 overflow-hidden">
        <div className="flex items-center justify-between mb-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={`${year}-${month}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="wt-title text-xl"
            >
              {year} 年 <span className="text-[var(--accent)]">{month + 1}</span> 月
            </motion.h2>
          </AnimatePresence>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => shiftMonth(-1)} className="wt-icon-btn" title="上个月">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                const target = new Date(now.getFullYear(), now.getMonth(), 1);
                setDirection(target > cursor ? 1 : -1);
                setCursor(target);
              }}
              className="wt-btn-secondary wt-btn-sm"
            >
              今天
            </button>
            <button type="button" onClick={() => shiftMonth(1)} className="wt-icon-btn" title="下个月">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 mb-1.5">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
              周{day}
            </div>
          ))}
        </div>

        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={`${year}-${month}`}
            custom={direction}
            variants={MONTH_SLIDE_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.4, ease: EASE_GENTLE }}
            className="grid grid-cols-7 gap-1.5"
          >
            {cells.map((cellDate) => {
              const key = toDateKey(cellDate);
              const inCurrentMonth = cellDate.getMonth() === month;
              const isToday = key === todayKey;
              const dayTasks = tasksByDate.get(key) ?? [];

              return (
                <div
                  key={key}
                  className={`group min-h-[96px] rounded-xl p-1.5 flex flex-col gap-1 transition-colors ${
                    isToday
                      ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-muted)]/60'
                  } ${inCurrentMonth ? '' : 'opacity-40'}`}
                >
                  <div className="flex items-center justify-between px-0.5">
                    <span
                      className={`text-xs w-6 h-6 flex items-center justify-center rounded-full tabular-nums ${
                        isToday
                          ? 'bg-[var(--accent-strong)] text-[#fffaf5] font-semibold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {cellDate.getDate()}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQuickCreate(cellDate)}
                      className="p-0.5 rounded-full text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] hover:bg-[var(--bg-card)] transition-opacity"
                      title="在此日期新建任务"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1 overflow-y-auto max-h-20 wt-scroll">
                    {dayTasks.map((task) => {
                      const urgency = getTaskUrgency(task);
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className={`w-full text-left px-1.5 py-0.5 rounded-md text-[11px] font-medium truncate transition-transform hover:-translate-y-px ${CHIP_STYLES[urgency]}`}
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
          </motion.div>
        </AnimatePresence>
      </div>

      {undatedTasks.length > 0 && (
        <div className="bento-card p-5 space-y-2.5">
          <div className="wt-title text-[15px]">无截止时间任务 ({undatedTasks.length})</div>
          <div className="flex flex-wrap gap-2">
            {undatedTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectTask(task)}
                className={`px-3 py-1 rounded-full text-xs font-medium ${CHIP_STYLES[getTaskUrgency(task)]}`}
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
