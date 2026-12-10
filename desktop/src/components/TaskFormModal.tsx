import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  CreateTaskInput,
  Task,
  TaskPriority,
  UpdateTaskInput,
} from '@workingtable/shared';
import { EASE_GENTLE } from './Motion.js';

interface TaskFormModalProps {
  open: boolean;
  editingTask: Task | null;
  defaultDueAt?: string | null;
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<void>;
  onUpdate: (id: string, patch: UpdateTaskInput) => Promise<void>;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  open,
  editingTask,
  defaultDueAt,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [dueLocal, setDueLocal] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setCourseName(editingTask.courseName);
      setDueLocal(toDatetimeLocalValue(editingTask.dueAt));
      setPriority(editingTask.priority);
      setUrl(editingTask.url ?? '');
      setDescription(editingTask.description ?? '');
      setSubtasks([]);
    } else {
      setTitle('');
      setCourseName('');
      setDueLocal(toDatetimeLocalValue(defaultDueAt));
      setPriority('medium');
      setUrl('');
      setDescription('');
      setSubtasks([]);
    }
    setSubtaskDraft('');
    setError(null);
  }, [open, editingTask, defaultDueAt]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleAddSubtask = () => {
    const trimmed = subtaskDraft.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, trimmed]);
    setSubtaskDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('请输入作业或任务标题');
      return;
    }

    const dueAt = dueLocal ? new Date(dueLocal).toISOString() : null;
    setSubmitting(true);
    setError(null);

    try {
      if (editingTask) {
        await onUpdate(editingTask.id, {
          title: title.trim(),
          courseName: courseName.trim(),
          dueAt,
          priority,
          url: url.trim() || null,
          description: description.trim() || null,
        });
      } else {
        await onCreate({
          title: title.trim(),
          courseName: courseName.trim(),
          dueAt,
          priority,
          url: url.trim() || null,
          description: description.trim() || null,
          subtasks,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="task-form-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE_GENTLE }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 backdrop-blur-[3px] p-4"
        >
          <motion.div
            key="task-form-dialog"
            data-polish-slot="modal-task-form"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.2, ease: EASE_GENTLE } }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--shadow-pop)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <h2 className="wt-title text-lg">
                {editingTask ? '编辑作业 / DDL' : '新建作业 / DDL'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="wt-icon-btn"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto wt-scroll"
            >
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  标题 *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例如：数据结构实验三报告"
                  className="wt-input !text-sm !py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    课程名称
                  </label>
                  <input
                    type="text"
                    value={courseName}
                    onChange={(e) => setCourseName(e.target.value)}
                    placeholder="例如：数据结构与算法"
                    className="wt-input !text-sm !py-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    优先级
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="wt-input !text-sm !py-2"
                  >
                    <option value="high">高优先级</option>
                    <option value="medium">中优先级</option>
                    <option value="low">低优先级</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    截止时间 (DDL)
                  </label>
                  <input
                    type="datetime-local"
                    value={dueLocal}
                    onChange={(e) => setDueLocal(e.target.value)}
                    className="wt-input !text-sm !py-2 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    原页面链接（可选）
                  </label>
                  <input
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                    className="wt-input !text-sm !py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  备注说明（可选）
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="提交要求、命名规范等..."
                  className="wt-input !text-sm !py-2"
                />
              </div>

              {!editingTask && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    初始子任务拆解（可选）
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={subtaskDraft}
                      onChange={(e) => setSubtaskDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubtask();
                        }
                      }}
                      placeholder="输入子任务后点添加"
                      className="wt-input flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubtask}
                      className="wt-btn-secondary shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加
                    </button>
                  </div>
                  {subtasks.length > 0 && (
                    <ul className="space-y-1.5">
                      {subtasks.map((st, idx) => (
                        <li
                          key={`${st}-${idx}`}
                          className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[var(--bg-muted)] text-xs text-[var(--text-primary)]"
                        >
                          <span className="truncate">{st}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSubtasks((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="wt-icon-btn !p-1 hover:!text-brick-500"
                            aria-label="删除子任务"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-brick-50 dark:bg-brick-500/10 px-3 py-2 text-xs text-brick-600 dark:text-brick-300">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="wt-btn-secondary"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="wt-btn-primary"
                >
                  {submitting ? '保存中...' : editingTask ? '保存修改' : '创建任务'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
