import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, RefreshCw, Search, X } from 'lucide-react';
import {
  getChaoxingCourseKey,
  type ChaoxingCourseSummary,
} from '@workingtable/shared';
import { DrawCheck, EASE_GENTLE } from './Motion.js';

interface ChaoxingCoursesModalProps {
  open: boolean;
  mode: 'manage' | 'pick-and-sync';
  courses: ChaoxingCourseSummary[];
  initialSelectedKeys: string[];
  loading: boolean;
  syncing: boolean;
  error: string | null;
  onClose: () => void;
  onRefreshCourses: () => Promise<void>;
  onConfirm: (
    selectedCourses: ChaoxingCourseSummary[],
    selectedKeys: string[],
    syncAfter: boolean
  ) => Promise<void>;
}

export const ChaoxingCoursesModal: React.FC<ChaoxingCoursesModalProps> = ({
  open,
  mode,
  courses,
  initialSelectedKeys,
  loading,
  syncing,
  error,
  onClose,
  onRefreshCourses,
  onConfirm,
}) => {
  const [selectedSet, setSelectedSet] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const allKeys = new Set(courses.map(getChaoxingCourseKey));
    const validInitial = initialSelectedKeys.filter((k) => allKeys.has(k));
    if (validInitial.length > 0) {
      setSelectedSet(new Set(validInitial));
    } else if (courses.length > 0 && initialSelectedKeys.length === 0) {
      // First-time setup: default select all fetched courses so user can uncheck old ones
      setSelectedSet(new Set(courses.map(getChaoxingCourseKey)));
    } else {
      setSelectedSet(new Set(initialSelectedKeys));
    }
    setQuery('');
  }, [open, courses, initialSelectedKeys]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !syncing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, syncing, onClose]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) => {
      const hay = `${c.courseName} ${c.teacherName} ${c.openTime}`.toLowerCase();
      return hay.includes(q);
    });
  }, [courses, query]);

  const selectedCourses = useMemo(
    () => courses.filter((c) => selectedSet.has(getChaoxingCourseKey(c))),
    [courses, selectedSet]
  );

  const toggleCourse = (key: string) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedSet(new Set(filteredCourses.map(getChaoxingCourseKey)));
  };

  const handleSelectNone = () => {
    setSelectedSet(new Set());
  };

  const handleSubmit = async (syncAfter: boolean) => {
    setSaving(true);
    try {
      const keys = selectedCourses.map(getChaoxingCourseKey);
      await onConfirm(selectedCourses, keys, syncAfter);
    } finally {
      setSaving(false);
    }
  };

  const busy = loading || saving || syncing;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="chaoxing-courses-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE_GENTLE }}
          onClick={() => {
            if (!busy) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 backdrop-blur-[3px] p-4"
        >
          <motion.div
            key="chaoxing-courses-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.2, ease: EASE_GENTLE } }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--shadow-pop)] overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-clay-50 text-clay-600 dark:bg-clay-500/15 dark:text-clay-300 shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="wt-title text-lg leading-tight">选择学习通同步课程</h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    勾选本学期需要拉取作业的课程，桌面端将记住你的选择。
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="wt-icon-btn"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2 shrink-0 bg-[var(--bg-elevated)]/60">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索课程名或教师..."
                  className="wt-input !rounded-full !py-1.5 pl-8"
                />
              </div>
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={busy || filteredCourses.length === 0}
                className="wt-btn-secondary wt-btn-sm"
              >
                全选
              </button>
              <button
                type="button"
                onClick={handleSelectNone}
                disabled={busy || selectedSet.size === 0}
                className="wt-btn-secondary wt-btn-sm"
              >
                全不选
              </button>
              <button
                type="button"
                onClick={() => void onRefreshCourses()}
                disabled={busy}
                className="wt-btn-secondary wt-btn-sm"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                {loading ? '拉取中...' : '刷新课程'}
              </button>
            </div>

            <div className="flex-1 min-h-[200px] overflow-y-auto wt-scroll px-6 py-4 space-y-2">
              {error && (
                <div className="rounded-xl bg-brick-50 dark:bg-brick-500/10 px-3.5 py-2.5 text-xs text-brick-600 dark:text-brick-300">
                  {error}
                </div>
              )}

              {loading && courses.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)] space-y-2">
                  <RefreshCw className="w-5 h-5 mx-auto animate-spin text-[var(--accent)]" />
                  <div>正在登录并获取学习通课程列表…</div>
                </div>
              ) : filteredCourses.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  {courses.length === 0
                    ? '暂未获取到课程列表，请点击上方「刷新课程」重试。'
                    : '没有匹配当前关键词的课程。'}
                </div>
              ) : (
                filteredCourses.map((course) => {
                  const key = getChaoxingCourseKey(course);
                  const checked = selectedSet.has(key);
                  const meta = [course.teacherName, course.openTime].filter(Boolean).join(' · ');
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleCourse(key)}
                      disabled={busy}
                      className={`w-full text-left px-3.5 py-2.5 rounded-2xl border transition-colors flex items-center gap-3 ${
                        checked
                          ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 dark:bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="shrink-0">
                        <DrawCheck checked={checked} size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {course.courseName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                          {meta || `课程 ID: ${course.courseId}`}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-6 py-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[var(--bg-card)]">
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                已勾选 <strong className="text-[var(--text-primary)]">{selectedCourses.length}</strong> /{' '}
                {courses.length} 门课程
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="wt-btn-secondary"
                >
                  取消
                </button>
                {mode === 'manage' && (
                  <button
                    type="button"
                    onClick={() => void handleSubmit(false)}
                    disabled={busy}
                    className="wt-btn-secondary"
                  >
                    {saving ? '保存中...' : '仅保存选择'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSubmit(true)}
                  disabled={busy || selectedCourses.length === 0}
                  className="wt-btn-primary"
                >
                  {syncing
                    ? '同步中...'
                    : `保存并同步 (${selectedCourses.length} 门)`}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
