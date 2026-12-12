import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  Link2,
  ListPlus,
  Play,
  Trash2,
} from 'lucide-react';
import {
  buildBilibiliCourseResumeUrl,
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
import { PageHeader } from '../components/Atmosphere.js';
import {
  AnimatedNumber,
  DrawCheck,
  EASE_GENTLE,
  Reveal,
  staggerChild,
  staggerParent,
} from '../components/Motion.js';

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
  const [loadedCovers, setLoadedCovers] = useState<Record<string, boolean>>({});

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
      <PageHeader
        eyebrow="Bilibili Courses"
        title="B 站网课中心"
        subtitle="粘贴视频链接导入目录 · 支持单集勾选、观看时长记录与 B 站跨平台自动续播。"
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`wt-btn-secondary ${
                showArchived
                  ? '!border-[var(--accent)] !bg-[var(--accent-soft)] !text-[var(--accent-ink)]'
                  : ''
              }`}
              aria-pressed={showArchived}
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchived ? '隐藏已归档' : '显示已归档'}
            </button>
            <button
              type="button"
              onClick={() => openModal('manual')}
              className="wt-btn-secondary"
            >
              <ListPlus className="w-3.5 h-3.5" /> 手动添加
            </button>
          </>
        }
      />

      {/* Quick URL Bar + Summary */}
      <Reveal delay={0.06} className="shrink-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bento-card p-4 lg:col-span-2 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && quickUrl.trim()) {
                e.preventDefault();
                openModal('url');
              }
            }}
            placeholder="粘贴 B 站分P/合集链接或 BV 号，点击右侧导入..."
            className="wt-input !rounded-full !py-2 !px-4 !text-sm flex-1 min-w-[220px]"
          />
          <button
            type="button"
            onClick={() => openModal('url')}
            className="wt-btn-primary shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" /> 解析导入
          </button>
        </div>

        <div className="bento-card bento-card-hover p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[var(--text-muted)]">在追网课</div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <AnimatedNumber
                value={summary.activeCount}
                className="wt-title text-[26px] leading-none"
              />
              <span className="text-xs text-[var(--text-muted)]">门</span>
            </div>
            <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-1">
              剩余 {formatStudyDuration(summary.remainingSec)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-[var(--text-muted)]">已学时长</div>
            <div className="wt-title text-lg tabular-nums !text-sage-600 dark:!text-sage-400 mt-1.5">
              {formatStudyDuration(summary.learnedSec)}
            </div>
          </div>
        </div>
      </Reveal>

      {/* Independent Scrollable Course List */}
      <div className="flex-1 min-h-0 overflow-y-auto wt-scroll pr-1 -mr-1">
        {visibleCourses.length === 0 ? (
          <div className="bento-card px-12 py-14 text-center">
            <VisualPlaceholder variant="empty" slot="empty-bilibili" />
            <div className="wt-title text-lg">暂无追更的 B 站网课</div>
            <p className="text-xs text-[var(--text-muted)] mt-1.5 mb-5">
              在上方输入 B 站分P/合集链接即可自动导入全套目录，并纳入扩展白名单追踪。
            </p>
            <button
              type="button"
              onClick={() => openModal('url')}
              className="wt-btn-primary"
            >
              <Link2 className="w-3.5 h-3.5" /> 导入第一门网课
            </button>
          </div>
        ) : (
          <motion.div
            variants={staggerParent}
            initial="initial"
            animate="animate"
            className="space-y-3 pb-2"
          >
            {visibleCourses.map((course) => {
              const stats = computeCourseStats(course);
              const resumeEp = pickResumeEpisode(course);
              const isExpanded = Boolean(expandedCourseIds[course.id]);
              const showFallbackCover = !course.coverUrl || brokenCovers[course.id];
              const isCoverLoaded = Boolean(loadedCovers[course.id]);

              return (
                <motion.div
                  key={course.id}
                  layout="position"
                  variants={staggerChild}
                  data-polish-slot="bilibili-course-card"
                  className={`bento-card bento-card-hover p-5 space-y-4 ${
                    course.archived ? 'opacity-70' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row gap-4 justify-between">
                    <div className="flex gap-4 min-w-0 flex-1">
                      {showFallbackCover ? (
                        <VisualPlaceholder
                          variant="cover"
                          slot="bilibili-cover"
                          seed={course.id}
                          className="w-32 h-20 rounded-xl border border-[var(--border-subtle)] shrink-0"
                        />
                      ) : (
                        <div className="relative w-32 h-20 rounded-xl border border-[var(--border-subtle)] shrink-0 overflow-hidden bg-[var(--bg-muted)]">
                          {!isCoverLoaded && (
                            <div className="absolute inset-0 wt-skeleton" aria-hidden="true" />
                          )}
                          <img
                            src={course.coverUrl!}
                            alt={course.title}
                            referrerPolicy="no-referrer"
                            onLoad={() =>
                              setLoadedCovers((prev) => ({ ...prev, [course.id]: true }))
                            }
                            onError={() =>
                              setBrokenCovers((prev) => ({ ...prev, [course.id]: true }))
                            }
                            data-polish-slot="bilibili-cover"
                            className={`w-full h-full object-cover transition-opacity duration-500 ${
                              isCoverLoaded ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="wt-chip bg-mist-50 text-mist-700 dark:bg-mist-500/15 dark:text-mist-300">
                            {COURSE_TYPE_LABEL[course.courseType] ?? course.courseType}
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            UP：{course.upName}
                          </span>
                          {course.archived && (
                            <span className="wt-chip-neutral">已归档</span>
                          )}
                        </div>

                        <h2 className="wt-title text-[17px] leading-snug truncate">
                          {course.title}
                        </h2>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
                            <span>
                              已完成 {stats.completedCount}/{stats.totalCount} 集 ·{' '}
                              <strong className="font-medium text-[var(--text-primary)]">
                                {stats.percent}%
                              </strong>
                            </span>
                            <span>剩余 {formatStudyDuration(stats.remainingSec)}</span>
                          </div>
                          <div
                            data-polish-slot="progress-bar"
                            className="h-2 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden"
                          >
                            <div
                              className="wt-progress-fill h-full bg-[var(--accent)] rounded-full"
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
                            onOpenExternal(buildBilibiliCourseResumeUrl(course, resumeEp))
                          }
                          title="打开 B 站视频页（由 B 站跨平台自动续播）"
                          className="wt-btn-primary"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> 继续观看
                        </button>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleExpand(course.id)}
                          className="wt-btn-secondary wt-btn-sm"
                        >
                          <motion.span
                            animate={{ rotate: isExpanded ? 90 : 0 }}
                            transition={{ duration: 0.3, ease: EASE_GENTLE }}
                            className="inline-flex"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </motion.span>
                          <span className="tabular-nums">目录 ({course.episodes.length})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void onSetArchived(course.id, !course.archived)}
                          className="wt-icon-btn"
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
                          className="wt-icon-btn hover:!text-brick-500"
                          title="删除网课"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key="episodes"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease: EASE_GENTLE }}
                        className="overflow-hidden"
                      >
                        <div className="pt-3 border-t border-[var(--border-subtle)] max-h-64 overflow-y-auto overflow-x-hidden wt-scroll pr-1 divide-y divide-[var(--border-subtle)]">
                          {course.episodes.map((ep) => (
                            <div
                              key={ep.id}
                              className="py-2 px-2 rounded-lg flex items-center justify-between gap-3 text-xs hover:bg-[var(--bg-muted)]/50 transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => void onToggleEpisode(ep.id, !ep.completed)}
                                  className="shrink-0"
                                  title={ep.completed ? '取消已完成' : '标记为已看完'}
                                >
                                  <DrawCheck checked={ep.completed} size={16} />
                                </button>
                                <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0">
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
                                <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                                  {formatClockDuration(ep.watchedSec)} /{' '}
                                  {formatClockDuration(ep.durationSec)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenExternal(
                                      buildBilibiliResumeUrl(
                                        ep.bvid,
                                        course.courseType === 'multi_p' || ep.pageNumber > 1
                                          ? ep.pageNumber
                                          : undefined
                                      )
                                    )
                                  }
                                  title="打开该分集（由 B 站自动续播）"
                                  className="wt-btn-secondary wt-btn-sm !text-[var(--accent-ink)]"
                                >
                                  <Play className="w-3 h-3 fill-current" /> 续播
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </motion.div>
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
