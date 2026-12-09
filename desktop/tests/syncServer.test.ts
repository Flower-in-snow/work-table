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
    tryPort(24500 + Math.floor(Math.random() * 1000));
  });
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const fn of cleanups.splice(0)) {
    await fn();
  }
});

describe('LocalSyncServer', () => {
  it('enforces Bearer token auth, handles ping/tasks/whitelist, and supports live ON/OFF toggling', async () => {
    const db = await WorkingTableDatabase.open();
    const safePort = await getSafeFreePort();
    const server = new LocalSyncServer(db, { portOverride: safePort });
    cleanups.push(async () => {
      await server.stop();
      db.close();
    });

    const started = await server.start();
    expect(started.running).toBe(true);
    expect(started.port).toBeGreaterThan(0);

    const baseUrl = `http://${started.host}:${started.port}`;
    const token = started.token;

    // 1. Missing token -> 401
    const unauthRes = await fetch(`${baseUrl}/api/health`);
    expect(unauthRes.status).toBe(401);

    // 2. Wrong token -> 401
    const wrongRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    expect(wrongRes.status).toBe(401);

    // 3. Valid token -> 200
    const healthRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { ok: boolean; app: string };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.app).toBe('workingtable');

    // 4. POST /api/ping -> writes sync log
    const pingRes = await fetch(`${baseUrl}/api/ping`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ source: 'extension-test', message: 'hello' }),
    });
    expect(pingRes.status).toBe(200);
    expect(db.listSyncLogs(10)[0]?.eventType).toBe('ping');

    // 5. POST /api/sync/tasks -> inserts & deduplicates
    const taskRes1 = await fetch(`${baseUrl}/api/sync/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'chaoxing',
        items: [
          {
            externalId: 'work-1',
            title: '实验报告 1',
            courseName: '操作系统',
            dueAt: '2026-12-20T12:00:00.000Z',
          },
        ],
      }),
    });
    expect(taskRes1.status).toBe(200);
    expect(await taskRes1.json()).toEqual({ ok: true, inserted: 1, updated: 0 });

    const taskRes2 = await fetch(`${baseUrl}/api/sync/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'chaoxing',
        items: [
          {
            externalId: 'work-1',
            title: '实验报告 1（更新）',
            courseName: '操作系统',
            dueAt: '2026-12-21T12:00:00.000Z',
          },
        ],
      }),
    });
    expect(await taskRes2.json()).toEqual({ ok: true, inserted: 0, updated: 1 });
    expect(db.listTasks()).toHaveLength(1);

    // 6. GET /api/sync/bilibili/whitelist
    db.upsertBilibiliCourse({
      bvid: 'BV1testWhite1',
      title: '测试网课',
      upName: '测试UP',
      episodes: [{ bvid: 'BV1testWhite1', pageNumber: 1, title: 'P1', durationSec: 120 }],
    });
    const wlRes = await fetch(`${baseUrl}/api/sync/bilibili/whitelist`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(wlRes.status).toBe(200);
    expect(await wlRes.json()).toEqual({ ok: true, bvids: ['BV1testWhite1'] });

    // 7. Toggle OFF -> stops listening immediately and persists setting
    const offState = await server.setEnabled(false);
    expect(offState.enabled).toBe(false);
    expect(offState.running).toBe(false);
    expect(db.getSettings().syncServerEnabled).toBe(false);

    await expect(
      fetch(`${baseUrl}/api/health`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).rejects.toThrow();

    // 8. Toggle ON -> starts listening again and accepts requests
    const onState = await server.setEnabled(true);
    expect(onState.enabled).toBe(true);
    expect(onState.running).toBe(true);
    expect(db.getSettings().syncServerEnabled).toBe(true);

    const restartedUrl = `http://${onState.host}:${onState.port}`;
    const healthAfterOn = await fetch(`${restartedUrl}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(healthAfterOn.status).toBe(200);

    // 9. POST /api/sync/bilibili/import with direct course payload
    const importRes = await fetch(`${restartedUrl}/api/sync/bilibili/import`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        course: {
          bvid: 'BV1importEx01',
          title: '扩展一键加入网课测试',
          upName: 'UP测试',
          episodes: [{ bvid: 'BV1importEx01', pageNumber: 1, title: 'P1', durationSec: 300 }],
        },
      }),
    });
    expect(importRes.status).toBe(200);
    expect(db.getBilibiliWhitelist()).toContain('BV1importEx01');
  });
});
