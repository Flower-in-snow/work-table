import type { BilibiliCourse, BilibiliEpisode } from '../types/bilibili.js';
import type { Task, TaskPriority, TaskStatus, TaskUrgency } from '../types/task.js';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function getTaskUrgency(
  task: Pick<Task, 'dueAt' | 'status'>,
  nowMs = Date.now()
): TaskUrgency {
  if (task.status === 'done') return 'done';
  if (!task.dueAt) return 'none';

  const dueMs = new Date(task.dueAt).getTime();
  if (Number.isNaN(dueMs)) return 'none';

  const diffMs = dueMs - nowMs;
  if (diffMs < 0) return 'overdue';
  if (diffMs <= DAY_MS) return 'urgent';
  if (diffMs <= 2 * DAY_MS) return 'soon';
  if (diffMs <= 3 * DAY_MS) return 'upcoming';
  return 'normal';
}

export function computePriorityFromDueAt(
  dueAt: string | null,
  nowMs = Date.now()
): TaskPriority | null {
  if (!dueAt) return null;
  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) return null;

  const diffMs = dueMs - nowMs;
  if (diffMs <= DAY_MS) return 'high';
  if (diffMs <= 2 * DAY_MS) return 'medium';
  return 'low';
}

export function getEffectiveTaskPriority(
  task: Pick<Task, 'dueAt' | 'priority' | 'status'>,
  nowMs = Date.now()
): TaskPriority | 'undated' {
  if (task.status !== 'done' && !task.dueAt) {
    return 'undated';
  }
  if (task.status !== 'done' && task.dueAt) {
    const dueMs = new Date(task.dueAt).getTime();
    if (!Number.isNaN(dueMs)) {
      const diffMs = dueMs - nowMs;
      if (diffMs <= DAY_MS) return 'high';
      if (diffMs <= 2 * DAY_MS) return 'medium';
      if (diffMs <= 3 * DAY_MS) return 'low';
    }
  }
  return task.priority;
}

export function formatCountdown(
  dueAt: string | null,
  status: TaskStatus,
  nowMs = Date.now()
): string {
  if (status === 'done') return '已完成';
  if (!dueAt) return '无截止时间';

  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) return '无截止时间';

  const diffMs = dueMs - nowMs;
  if (diffMs < 0) {
    const overdueMs = Math.abs(diffMs);
    const days = Math.floor(overdueMs / DAY_MS);
    const hours = Math.floor((overdueMs % DAY_MS) / HOUR_MS);
    if (days >= 1) return `已逾期 ${days} 天`;
    if (hours >= 1) return `已逾期 ${hours} 小时`;
    const mins = Math.max(1, Math.floor(overdueMs / 60000));
    return `已逾期 ${mins} 分钟`;
  }

  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  const mins = Math.floor((diffMs % HOUR_MS) / 60000);

  if (days >= 1) {
    return hours > 0 ? `剩余 ${days} 天 ${hours} 小时` : `剩余 ${days} 天`;
  }
  if (hours >= 1) {
    return mins > 0 ? `剩余 ${hours} 小时 ${mins} 分` : `剩余 ${hours} 小时`;
  }
  return `剩余 ${Math.max(1, mins)} 分钟`;
}

export function formatClockDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatStudyDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  if (safe === 0) return '0 分钟';
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0 && mins > 0) return `${hours} 小时 ${mins} 分`;
  if (hours > 0) return `${hours} 小时`;
  return `${Math.max(1, mins)} 分钟`;
}

export function buildBilibiliResumeUrl(
  bvid: string,
  pageNumber?: number
): string {
  const base = `https://www.bilibili.com/video/${bvid}`;
  if (pageNumber == null) {
    return base;
  }
  const safePage = Math.max(1, Math.floor(pageNumber));
  return `${base}?p=${safePage}`;
}

export function buildBilibiliCourseResumeUrl(
  course: Pick<BilibiliCourse, 'bvid' | 'courseType'>,
  resumeEpisode?: Pick<BilibiliEpisode, 'bvid' | 'pageNumber'> | null
): string {
  if (course.courseType === 'collection' && resumeEpisode) {
    return buildBilibiliResumeUrl(
      resumeEpisode.bvid,
      resumeEpisode.pageNumber > 1 ? resumeEpisode.pageNumber : undefined
    );
  }
  return buildBilibiliResumeUrl(course.bvid);
}
