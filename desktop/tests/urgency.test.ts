import { describe, expect, it } from 'vitest';
import {
  computePriorityFromDueAt,
  formatClockDuration,
  formatCountdown,
  formatStudyDuration,
  getEffectiveTaskPriority,
  getTaskUrgency,
} from '@workingtable/shared';

describe('Urgency, priority & formatting helpers', () => {
  const now = new Date('2026-12-10T12:00:00.000Z').getTime();

  it('classifies task urgency across done, none, overdue, urgent (24h), soon (48h), upcoming (72h), and normal', () => {
    expect(getTaskUrgency({ status: 'done', dueAt: '2026-12-09T00:00:00.000Z' }, now)).toBe(
      'done'
    );
    expect(getTaskUrgency({ status: 'todo', dueAt: null }, now)).toBe('none');
    expect(getTaskUrgency({ status: 'todo', dueAt: '2026-12-10T11:00:00.000Z' }, now)).toBe(
      'overdue'
    );
    // <= 24h -> urgent
    expect(getTaskUrgency({ status: 'todo', dueAt: '2026-12-11T06:00:00.000Z' }, now)).toBe(
      'urgent'
    );
    // 24h < diff <= 48h -> soon
    expect(getTaskUrgency({ status: 'todo', dueAt: '2026-12-12T00:00:00.000Z' }, now)).toBe(
      'soon'
    );
    // 48h < diff <= 72h -> upcoming
    expect(getTaskUrgency({ status: 'todo', dueAt: '2026-12-12T18:00:00.000Z' }, now)).toBe(
      'upcoming'
    );
    // > 72h -> normal
    expect(getTaskUrgency({ status: 'todo', dueAt: '2026-12-20T12:00:00.000Z' }, now)).toBe(
      'normal'
    );
  });

  it('computes dynamic 24h/48h/72h priority and distinct undated status', () => {
    expect(computePriorityFromDueAt('2026-12-11T06:00:00.000Z', now)).toBe('high');
    expect(computePriorityFromDueAt('2026-12-12T00:00:00.000Z', now)).toBe('medium');
    expect(computePriorityFromDueAt('2026-12-13T00:00:00.000Z', now)).toBe('low');
    expect(computePriorityFromDueAt(null, now)).toBeNull();

    expect(
      getEffectiveTaskPriority({ status: 'todo', dueAt: null, priority: 'medium' }, now)
    ).toBe('undated');
    expect(
      getEffectiveTaskPriority(
        { status: 'todo', dueAt: '2026-12-11T00:00:00.000Z', priority: 'low' },
        now
      )
    ).toBe('high');
    expect(
      getEffectiveTaskPriority(
        { status: 'todo', dueAt: '2026-12-12T00:00:00.000Z', priority: 'low' },
        now
      )
    ).toBe('medium');
    expect(
      getEffectiveTaskPriority(
        { status: 'todo', dueAt: '2026-12-13T00:00:00.000Z', priority: 'high' },
        now
      )
    ).toBe('low');
  });

  it('formats countdowns and video durations cleanly', () => {
    expect(formatCountdown(null, 'todo', now)).toBe('无截止时间');
    expect(formatCountdown('2026-12-10T10:00:00.000Z', 'done', now)).toBe('已完成');
    expect(formatCountdown('2026-12-08T12:00:00.000Z', 'todo', now)).toBe('已逾期 2 天');
    expect(formatCountdown('2026-12-10T15:30:00.000Z', 'todo', now)).toBe('剩余 3 小时 30 分');

    expect(formatClockDuration(65)).toBe('01:05');
    expect(formatClockDuration(3661)).toBe('1:01:01');
    expect(formatStudyDuration(0)).toBe('0 分钟');
    expect(formatStudyDuration(5400)).toBe('1 小时 30 分');
  });
});
