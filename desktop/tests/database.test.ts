import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WorkingTableDatabase } from '../electron/db/database.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('WorkingTableDatabase', () => {
  it('initializes default settings with a 32-char hex token and persists toggle changes to disk', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-db-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'workingtable.sqlite');

    const db1 = await WorkingTableDatabase.open(dbPath);
    const initial = db1.getSettings();
    expect(initial.syncServerEnabled).toBe(true);
    expect(initial.syncServerPort).toBe(23845);
    expect(initial.syncServerToken).toMatch(/^[0-9a-f]{32}$/);

    db1.updateSettings({ syncServerEnabled: false, theme: 'dark', syncServerPort: 24001 });
    db1.close();

    const db2 = await WorkingTableDatabase.open(dbPath);
    const reloaded = db2.getSettings();
    expect(reloaded.syncServerEnabled).toBe(false);
    expect(reloaded.theme).toBe('dark');
    expect(reloaded.syncServerPort).toBe(24001);
    expect(reloaded.syncServerToken).toBe(initial.syncServerToken);
    db2.close();
  });

  it('inserts and deduplicates external tasks while preserving local done status', async () => {
    const db = await WorkingTableDatabase.open();
    const first = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-101',
        title: '高等数学第三次作业',
        courseName: '高等数学 A',
        dueAt: '2026-12-15T23:59:00.000Z',
        url: 'https://mooc1.chaoxing.com/work/101',
      },
    ]);
    expect(first).toEqual({ inserted: 1, updated: 0, removed: 0 });

    const second = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-101',
        title: '高等数学第三次作业（已延期）',
        courseName: '高等数学 A',
        dueAt: '2026-12-18T23:59:00.000Z',
        status: 'done',
      },
    ]);
    expect(second).toEqual({ inserted: 0, updated: 1, removed: 0 });

    // Even if a later sync says todo, local done status should remain preserved
    const third = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-101',
        title: '高等数学第三次作业（已延期）',
        courseName: '高等数学 A',
        dueAt: '2026-12-18T23:59:00.000Z',
        status: 'todo',
      },
    ]);
    expect(third).toEqual({ inserted: 0, updated: 1, removed: 0 });

    const tasks = db.listTasks();
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('高等数学第三次作业（已延期）');
    expect(tasks[0].status).toBe('done');
    db.close();
  });

  it('tracks bilibili progress for whitelisted courses and auto-completes at >= 90%', async () => {
    const db = await WorkingTableDatabase.open();
    db.upsertBilibiliCourse({
      bvid: 'BV1xx411c7mD',
      title: '计算机网络精讲',
      upName: '课程团队',
      episodes: [
        { bvid: 'BV1xx411c7mD', pageNumber: 1, title: '第1讲 概述', durationSec: 1000 },
        { bvid: 'BV1xx411c7mD', pageNumber: 2, title: '第2讲 物理层', durationSec: 1000 },
      ],
    });

    expect(db.getBilibiliWhitelist()).toEqual(['BV1xx411c7mD']);

    const below = db.recordBilibiliProgress({
      bvid: 'BV1xx411c7mD',
      pageNumber: 1,
      watchedSec: 850,
      durationSec: 1000,
    });
    expect(below).toEqual({ matched: true, completed: false });

    const above = db.recordBilibiliProgress({
      bvid: 'BV1xx411c7mD',
      pageNumber: 1,
      watchedSec: 900,
      durationSec: 1000,
    });
    expect(above).toEqual({ matched: true, completed: true });

    const unmatched = db.recordBilibiliProgress({
      bvid: 'BV1otherVideo',
      pageNumber: 1,
      watchedSec: 500,
      durationSec: 500,
    });
    expect(unmatched).toEqual({ matched: false, completed: false });

    db.addSyncLog({
      source: 'test',
      eventType: 'ping',
      itemCount: 1,
      summary: 'Test ping',
    });
    expect(db.listSyncLogs(10)).toHaveLength(1);
    expect(db.exportBackup().bilibiliCourses).toHaveLength(1);
    db.close();
  });

  it('supports manual task CRUD, subtasks cascade, collection whitelist, episode toggles, and backup import', async () => {
    const db = await WorkingTableDatabase.open();

    // 1. Manual task + subtasks CRUD
    const created = db.createTask({
      title: '编译原理实验二',
      courseName: '编译原理',
      dueAt: '2026-12-20T12:00:00.000Z',
      priority: 'high',
      subtasks: ['写词法分析器', '整理实验报告'],
    });
    expect(created.source).toBe('manual');
    expect(created.subtasks).toHaveLength(2);

    const addedSub = db.addSubtask(created.id, '提交代码');
    expect(addedSub.sortOrder).toBe(3);

    const toggledSub = db.toggleSubtask(addedSub.id);
    expect(toggledSub?.completed).toBe(true);
    expect(db.deleteSubtask(addedSub.id)).toBe(true);

    const updatedTask = db.updateTask(created.id, { title: '编译原理实验二（终版）' });
    expect(updatedTask?.title).toBe('编译原理实验二（终版）');

    const doneTask = db.toggleTaskStatus(created.id);
    expect(doneTask?.status).toBe('done');

    // 2. Collection course with distinct BV IDs per episode
    const collection = db.upsertBilibiliCourse({
      bvid: 'BV1colRoot01',
      title: '操作系统合集',
      upName: 'OS 团队',
      courseType: 'collection',
      episodes: [
        { bvid: 'BV1colEp0001', pageNumber: 1, sortOrder: 1, title: '第1集 进程', durationSec: 600 },
        { bvid: 'BV1colEp0002', pageNumber: 1, sortOrder: 2, title: '第2集 内存', durationSec: 800 },
      ],
    });
    expect(collection.episodes).toHaveLength(2);
    expect(db.getBilibiliWhitelist()).toEqual(
      expect.arrayContaining(['BV1colRoot01', 'BV1colEp0001', 'BV1colEp0002'])
    );

    const toggledEp = db.toggleBilibiliEpisodeCompleted(collection.episodes[0].id, true);
    expect(toggledEp?.completed).toBe(true);

    // 3. Export & Import round-trip into a fresh DB
    const backup = db.exportBackup();
    const db2 = await WorkingTableDatabase.open();
    const imported = db2.importBackup(backup);
    expect(imported).toEqual({ tasksImported: 1, coursesImported: 1 });
    expect(db2.listTasks()[0].subtasks).toHaveLength(2);
    expect(db2.listBilibiliCourses()[0].episodes[0].completed).toBe(true);

    // 4. Archive & Delete
    expect(db.setBilibiliCourseArchived(collection.id, true)).toBe(true);
    expect(db.getBilibiliWhitelist()).toEqual([]);
    expect(db.deleteBilibiliCourse(collection.id)).toBe(true);
    expect(db.listBilibiliCourses(true)).toHaveLength(0);

    expect(db.deleteTask(created.id)).toBe(true);
    expect(db.listTasks()).toHaveLength(0);

    db.close();
    db2.close();
  });

  it('bulk deletes completed tasks without resurrecting them on re-sync, removes expired tasks, and preserves real course names', async () => {
    const db = await WorkingTableDatabase.open();

    // Seed manual done + manual todo + chaoxing done + chaoxing stale todo
    const manualDone = db.createTask({ title: '手动已完成', courseName: '自习' });
    db.toggleTaskStatus(manualDone.id);
    db.createTask({ title: '手动待办', courseName: '自习' });

    db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-done-1',
        title: '实验1 常用电子仪器的使用',
        courseName: '模拟电子技术实验',
        dueAt: null,
        status: 'done',
      },
      {
        externalId: 'cx-exp-2',
        title: '实验2 二极管极性的判别及直流稳压电源电路(副本)',
        courseName: '模拟电子技术实验',
        dueAt: null,
        status: 'todo',
      },
      {
        externalId: 'cx-active-8',
        title: '实验8 负反馈放大电路',
        courseName: '模拟电子技术实验',
        dueAt: '2026-12-27T23:59:00.000Z',
        status: 'todo',
      },
    ]);

    // 1. One-click delete all completed tasks (1 manual done + 1 chaoxing done)
    const deleted = db.deleteCompletedTasks();
    expect(deleted).toEqual({ deletedCount: 2 });
    const afterBulkDelete = db.listTasks().map((t) => t.title);
    expect(afterBulkDelete).toHaveLength(3);
    expect(afterBulkDelete).toEqual(
      expect.arrayContaining([
        '实验8 负反馈放大电路',
        '实验2 二极管极性的判别及直流稳压电源电路(副本)',
        '手动待办',
      ])
    );

    // 2. Re-sync:
    // - cx-done-1 (still done) MUST NOT resurrect
    // - cx-exp-2 (expired: true) MUST be removed from tasks
    // - cx-exp-new (new expired: true) MUST NOT be inserted
    // - cx-active-8 with generic courseName '作业列表' MUST keep '模拟电子技术实验'
    const resync = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-done-1',
        title: '实验1 常用电子仪器的使用',
        courseName: '模拟电子技术实验',
        dueAt: null,
        status: 'done',
      },
      {
        externalId: 'cx-exp-2',
        title: '实验2 二极管极性的判别及直流稳压电源电路(副本)',
        courseName: '作业列表',
        dueAt: null,
        status: 'todo',
        expired: true,
      },
      {
        externalId: 'cx-exp-new',
        title: '历史已过期作业',
        courseName: '模拟电子技术实验',
        dueAt: null,
        status: 'todo',
        expired: true,
      },
      {
        externalId: 'cx-active-8',
        title: '实验8 负反馈放大电路',
        courseName: '作业列表',
        dueAt: '2026-12-27T23:59:00.000Z',
        status: 'todo',
      },
    ]);
    expect(resync).toEqual({ inserted: 0, updated: 1, removed: 1 });

    const remaining = db.listTasks();
    expect(remaining).toHaveLength(2);
    const active8 = remaining.find((t) => t.externalId === 'cx-active-8');
    expect(active8?.courseName).toBe('模拟电子技术实验');
    expect(remaining.find((t) => t.externalId === 'cx-exp-2')).toBeUndefined();
    expect(remaining.find((t) => t.externalId === 'cx-done-1')).toBeUndefined();

    // 3. If a dismissed completed task is reopened as todo by teacher, it can return
    const reopened = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-done-1',
        title: '实验1 常用电子仪器的使用（重做）',
        courseName: '模拟电子技术实验',
        dueAt: '2026-12-30T23:59:00.000Z',
        status: 'todo',
      },
    ]);
    expect(reopened).toEqual({ inserted: 1, updated: 0, removed: 0 });

    // 4. Manually deleting a todo external task must prevent it from resurrecting on subsequent syncs
    const activeTodo = db.listTasks().find((t) => t.externalId === 'cx-active-8');
    expect(activeTodo).toBeDefined();
    expect(db.deleteTask(activeTodo!.id)).toBe(true);

    const resyncAfterManualDelete = db.upsertExternalTasks('chaoxing', [
      {
        externalId: 'cx-active-8',
        title: '实验8 负反馈放大电路',
        courseName: '模拟电子技术实验',
        dueAt: '2026-12-27T23:59:00.000Z',
        status: 'todo',
      },
    ]);
    expect(resyncAfterManualDelete).toEqual({ inserted: 0, updated: 0, removed: 0 });
    expect(db.listTasks().find((t) => t.externalId === 'cx-active-8')).toBeUndefined();

    db.close();
  });
});
