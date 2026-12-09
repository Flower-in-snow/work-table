import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Link2,
  ListPlus,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import {
  buildBilibiliResumeUrl,
  formatClockDuration,
  formatStudyDuration,
  type BilibiliCourse,
  type BilibiliCourseInput,
  type BilibiliEpisode,
  type ParsedBilibiliPreview,
} from '@workingtable/shared';
import { BilibiliImportModal } from '../components/BilibiliImportModal.js';
import { VisualPlaceholder } from '../components/VisualPlaceholder.js';

interface BilibiliPageProps {
  courses: BilibiliCourse[];
  onParseUrl: (rawInput: string) => Promise<ParsedBilibiliPreview>;
  onImportCourse: (input: BilibiliCourseInput) => Promise<void>;
  onToggleEpisode: (episodeId: string, completed?: boolean) => Promise<void>;
  onSetArchived: (courseId: string, archived: boolean) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
  onOpenExternal: (url: string) => void;
}

const COURSE_TYPE_LABEL: Record<string, string> = {
  multi_p: '分P课程',
  collection: '合集课程',
  single: '单集视频',
};

export function pickResumeEpisode(course: BilibiliCourse): BilibiliEpisode | null {
  if (course.episodes.length === 0) return null;
  const incomplete = course.episodes.filter((ep) => !ep.completed);
  if (incomplete.length === 0) return course.episodes[0];
  const withTimestamp = [...incomplete]
    .filter((ep) => ep.lastWatchedAt)
    .sort((a, b) => (b.lastWatchedAt ?? '').localeCompare(a.lastWatchedAt ?? ''));
  return withTimestamp[0] ?? incomplete[0];
}

export function computeCourseStats(course: BilibiliCourse) {
  const totalCount = course.episodes.length;
  const completedCount = course.episodes.filter((e) => e.completed).length;
  const totalSec = course.episodes.reduce((sum, e) => sum + e.durationSec, 0);
  const learnedSec = course.episodes.reduce((sum, e) => {
    if (e.completed) return sum + e.durationSec;
    return sum + Math.min(e.durationSec, e.watchedSec);
  }, 0);
  const remainingSec = Math.max(0, totalSec - learnedSec);
  const percent =
    totalSec > 0
      ? Math.min(100, Math.round((learnedSec / totalSec) * 100))
      : totalCount > 0
        ? Math.round((completedCount / totalCount) * 100)
        : 0;

  return { totalCount, completedCount, totalSec, learnedSec, remainingSec, percent };
}

export const BilibiliPage: React.FC<BilibiliPageProps> = ({
  courses,
  onParseUrl,
  onImportCourse,
  onToggleEpisode,
  onSetArchived,
  onDeleteCourse,
  onOpenExternal,
}) => {
  const [quickUrl, setQuickUrl] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'url' | 'manual'>('url');
  const [showArchived, setShowArchived] = useState(false);
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<string, boolean>>({});
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});

  const visibleCourses = useMemo(
    () => courses.filter((c) => (showArchived ? true : !c.archived)),
    [courses, showArchived]
  );

  const summary = useMemo(() => {
    const active = courses.filter((c) => !c.archived);
    let totalSec = 0;
    let learnedSec = 0;
    for (const c of active) {
      const stats = computeCourseStats(c);
      totalSec += stats.totalSec;
      learnedSec += stats.learnedSec;
    }
    return {
      activeCount: active.length,
      learnedSec,
      remainingSec: Math.max(0, totalSec - learnedSec),
    };
  }, [courses]);

  const toggleExpand = (courseId: string) => {
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  };

  const openModal = (mode: 'url' | 'manual') => {
    setModalMode(mode);
    setModalOpen(true);
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-4">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            B 站网课中心
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            粘贴视频链接导入目录 · 支持单集勾选、剩余学时计算与带时间戳一键续播。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer px-2">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            显示已归档
          </label>
          <button
            type="button"
            onClick={() => openModal('manual')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            <ListPlus className="w-3.5 h-3.5" /> 手动添加
          </button>
        </div>
      </div>

      {/* Quick URL Bar + Summary */}
      <div className="shrink-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bento-card p-4 lg:col-span-2 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="粘贴 B 站分P/合集链接或 BV 号，点击右侧导入..."
            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={() => openModal('url')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
          >
            <Link2 className="w-3.5 h-3.5" /> 解析导入
          </button>
        </div>

        <div className="bento-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--text-muted)]">在追网课 ({summary.activeCount} 门)</div>
            <div className="text-sm font-semibold text-[var(--text-primary)] mt-1">
              剩余 {formatStudyDuration(summary.remainingSec)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-[var(--text-muted)]">已学时长</div>
            <div className="text-sm font-medium text-emerald-600 dark:text-emerald-400 mt-1">
              {formatStudyDuration(summary.learnedSec)}
            </div>
          </div>
        </div>
      </div>

      {/* Independent Scrollable Course List */}
      <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1">
        {visibleCourses.length === 0 ? (
          <div className="bento-card p-12 text-center">
            <VisualPlaceholder variant="empty" slot="empty-bilibili" />
            <div className="text-sm font-medium text-[var(--text-primary)]">暂无追更的 B 站网课</div>
            <p className="text-xs text-[var(--text-muted)] mt-1 mb-4">
              在上方输入 B 站分P/合集链接即可自动导入全套目录，并纳入扩展白名单追踪。
            </p>
            <button
              type="button"
              onClick={() => openModal('url')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
            >
              <Link2 className="w-3.5 h-3.5" /> 导入第一门网课
            </button>
          </div>
        ) : (
          <div className="space-y-3">
          {visibleCourses.map((course) => {
            const stats = computeCourseStats(course);
            const resumeEp = pickResumeEpisode(course);
            const isExpanded = Boolean(expandedCourseIds[course.id]);
            const showFallbackCover = !course.coverUrl || brokenCovers[course.id];

            return (
              <div
                key={course.id}
                data-polish-slot="bilibili-course-card"
                className={`bento-card p-4 space-y-4 ${course.archived ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col sm:flex-row gap-4 justify-between">
                  <div className="flex gap-3.5 min-w-0">
                    {showFallbackCover ? (
                      <VisualPlaceholder
                        variant="cover"
                        slot="bilibili-cover"
                        className="w-28 h-18 shrink-0"
                      />
                    ) : (
                      <img
                        src={course.coverUrl!}
                        alt={course.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenCovers((prev) => ({ ...prev, [course.id]: true }))
                        }
                        data-polish-slot="bilibili-cover"
                        className="w-28 h-18 object-cover rounded-xl border border-[var(--border-subtle)] shrink-0 bg-[var(--bg-muted)]"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                          {COURSE_TYPE_LABEL[course.courseType] ?? course.courseType}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">
                          UP：{course.upName}
                        </span>
                        {course.archived && (
                          <span className="px-2 py-0.5 text-[11px] rounded-md bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                            已归档
                          </span>
                        )}
                      </div>

                      <h2 className="text-base font-semibold text-[var(--text-primary)] truncate">
                        {course.title}
                      </h2>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                          <span>
                            已完成 {stats.completedCount}/{stats.totalCount} 集 ·{' '}
                            <strong className="text-[var(--text-primary)]">{stats.percent}%</strong>
                          </span>
                          <span>剩余 {formatStudyDuration(stats.remainingSec)}</span>
                        </div>
                        <div
                          data-polish-slot="progress-bar"
                          className="h-2 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden"
                        >
                          <div
                            className="h-full bg-indigo-600 rounded-full"
                            style={{ width: `${stats.percent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                      >
                        <Play className="w-3.5 h-3.5" /> 继续观看
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleExpand(course.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        目录 ({course.episodes.length})
                      </button>

                      <button
                        type="button"
                        onClick={() => void onSetArchived(course.id, !course.archived)}
                        className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                        title={course.archived ? '恢复网课' : '归档网课'}
                      >
                        {course.archived ? (
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认删除网课「${course.title}」及其全部学习进度吗？`
                            )
                          ) {
                            void onDeleteCourse(course.id);
                          }
                        }}
                        className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-rose-500 hover:bg-[var(--bg-muted)]"
                        title="删除网课"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] max-h-64 overflow-y-auto wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
                    {course.episodes.map((ep) => (
                      <div
                        key={ep.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => void onToggleEpisode(ep.id, !ep.completed)}
                            className="shrink-0 text-[var(--text-secondary)] hover:text-indigo-600"
                            title={ep.completed ? '取消已完成' : '标记为已看完'}
                          >
                            {ep.completed ? (
                              <CheckSquare className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                          <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                            P{ep.sortOrder}
                          </span>
                          <span
                            className={`truncate ${
                              ep.completed
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {ep.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {formatClockDuration(ep.watchedSec)} /{' '}
                            {formatClockDuration(ep.durationSec)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenExternal(
                                buildBilibiliResumeUrl(ep.bvid, ep.pageNumber, ep.watchedSec)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border-subtle)] text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-[var(--bg-muted)]"
                          >
                            <Play className="w-3 h-3" /> 续播
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          </div>
        )}
      </div>

      <BilibiliImportModal
        open={modalOpen}
        initialUrl={quickUrl}
        initialMode={modalMode}
        onClose={() => setModalOpen(false)}
        onParseUrl={onParseUrl}
        onImportCourse={async (input) => {
          await onImportCourse(input);
          setQuickUrl('');
        }}
      />
    </div>
  );
};
