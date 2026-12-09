import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WorkingTableDatabase } from '../electron/db/database.js';
import { LocalSyncServer } from '../electron/sync/syncServer.js';

function getSafeFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (candidate: number) => {
      if (candidate > 29999) {
        reject(new Error('No free safe port found'));
        return;
      }
      const srv = net.createServer();
      srv.once('error', () => tryPort(candidate + 1));
      srv.once('listening', () => {
        srv.close(() => resolve(candidate));
      });
      srv.listen(candidate, '127.0.0.1');
    };
    tryPort(25500 + Math.floor(Math.random() * 1000));
  });
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const fn of cleanups.splice(0)) {
    await fn();
  }
});

describe('End-to-End Sync & Adapter Enforcement Flows', () => {
  it('completes Chaoxing DDL sync, 24h/48h/72h priority assignment, undated preservation, Bilibili whitelist progress, and adapter switch enforcement', async () => {
    const db = await WorkingTableDatabase.open();
    const safePort = await getSafeFreePort();
    const server = new LocalSyncServer(db, { portOverride: safePort });
    cleanups.push(async () => {
      await server.stop();
      db.close();
    });

    const state = await server.start();
    const baseUrl = `http://${state.host}:${state.port}`;
    const headers = {
      Authorization: `Bearer ${state.token}`,
      'Content-Type': 'application/json',
    };

    const now = Date.now();
    const hoursFromNow = (h: number) => new Date(now + h * 3600 * 1000).toISOString();

    // 1. Chaoxing E2E batch sync with 12h, 36h, 60h, undated, and done tasks
    const syncRes = await fetch(`${baseUrl}/api/sync/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        source: 'chaoxing',
        items: [
          {
            externalId: 'cx-undated',
            title: '期中开放式论文（未设截止）',
            courseName: '人工智能思维',
            dueAt: null,
            status: 'todo',
          },
          {
            externalId: 'cx-60h',
            title: '模电实验预习',
            courseName: '模拟电子技术',
            dueAt: hoursFromNow(60),
            status: 'todo',
          },
          {
            externalId: 'cx-12h',
            title: '信号与系统作业三',
            courseName: '信号与系统',
            dueAt: hoursFromNow(12),
            status: 'todo',
          },
          {
            externalId: 'cx-36h',
            title: '数电实验报告',
            courseName: '数字电路与逻辑设计',
            dueAt: hoursFromNow(36),
            status: 'todo',
          },
        ],
      }),
    });
    expect(syncRes.status).toBe(200);
    expect(await syncRes.json()).toEqual({ ok: true, inserted: 4, updated: 0 });

    const storedTasks = db.listTasks();
    expect(storedTasks.map((t) => t.externalId)).toEqual([
      'cx-12h',
      'cx-36h',
      'cx-60h',
      'cx-undated',
    ]);
    expect(storedTasks[0].priority).toBe('high');
    expect(storedTasks[1].priority).toBe('medium');
    expect(storedTasks[2].priority).toBe('low');
    expect(storedTasks[3].dueAt).toBeNull();

    // Mark cx-12h done locally, then re-sync as todo -> done status must remain preserved
    db.toggleTaskStatus(storedTasks[0].id);
    const resyncRes = await fetch(`${baseUrl}/api/sync/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        source: 'chaoxing',
        items: [
          {
            externalId: 'cx-12h',
            title: '信号与系统作业三',
            courseName: '信号与系统',
            dueAt: hoursFromNow(12),
            status: 'todo',
          },
        ],
      }),
    });
    expect(await resyncRes.json()).toEqual({ ok: true, inserted: 0, updated: 1 });
    expect(db.getTaskById(storedTasks[0].id)?.status).toBe('done');

    // 2. Bilibili E2E multi-BV import -> whitelist -> progress <90% -> progress >=90%
    const importRes = await fetch(`${baseUrl}/api/sync/bilibili/import`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        course: {
          bvid: 'BV1e2eRoot01',
          title: '数字电路精讲合集',
          upName: '电工电子团队',
          courseType: 'collection',
          episodes: [
            { bvid: 'BV1e2eEp0001', pageNumber: 1, sortOrder: 1, title: '第1讲 门电路', durationSec: 1000 },
            { bvid: 'BV1e2eEp0002', pageNumber: 1, sortOrder: 2, title: '第2讲 触发器', durationSec: 1000 },
          ],
        },
      }),
    });
    expect(importRes.status).toBe(200);

    const wlRes1 = await fetch(`${baseUrl}/api/sync/bilibili/whitelist`, { headers });
    const wlBody1 = (await wlRes1.json()) as { ok: boolean; bvids: string[] };
    expect(wlBody1.bvids).toEqual(
      expect.arrayContaining(['BV1e2eRoot01', 'BV1e2eEp0001', 'BV1e2eEp0002'])
    );

    const prog50 = await fetch(`${baseUrl}/api/sync/bilibili/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        bvid: 'BV1e2eEp0001',
        pageNumber: 1,
        watchedSec: 500,
        durationSec: 1000,
      }),
    });
    expect(await prog50.json()).toEqual({ ok: true, matched: true, completed: false });

    const prog92 = await fetch(`${baseUrl}/api/sync/bilibili/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        bvid: 'BV1e2eEp0001',
        pageNumber: 1,
        watchedSec: 920,
        durationSec: 1000,
      }),
    });
    expect(await prog92.json()).toEqual({ ok: true, matched: true, completed: true });

    // 3. Adapter switch enforcement: disable chaoxing & bilibili
    db.updateSettings({
      adapters: {
        chaoxing: false,
        bilibili: false,
        zhihuishu: false,
        icourse163: false,
      },
    });

    const blockedTaskRes = await fetch(`${baseUrl}/api/sync/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ source: 'chaoxing', items: [] }),
    });
    expect(blockedTaskRes.status).toBe(403);

    const blockedBiliProgress = await fetch(`${baseUrl}/api/sync/bilibili/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        bvid: 'BV1e2eEp0001',
        pageNumber: 1,
        watchedSec: 950,
        durationSec: 1000,
      }),
    });
    expect(blockedBiliProgress.status).toBe(403);

    const blockedBiliImport = await fetch(`${baseUrl}/api/sync/bilibili/import`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: 'BV1e2eRoot01' }),
    });
    expect(blockedBiliImport.status).toBe(403);

    const disabledWl = await fetch(`${baseUrl}/api/sync/bilibili/whitelist`, { headers });
    expect(await disabledWl.json()).toEqual({ ok: true, bvids: [] });

    // Re-enable adapters -> succeeds again
    db.updateSettings({
      adapters: {
        chaoxing: true,
        bilibili: true,
        zhihuishu: false,
        icourse163: false,
      },
    });
    const restoredWl = await fetch(`${baseUrl}/api/sync/bilibili/whitelist`, { headers });
    expect(((await restoredWl.json()) as { bvids: string[] }).bvids.length).toBe(3);
  });
});
