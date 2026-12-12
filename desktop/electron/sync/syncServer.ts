import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  APP_VERSION,
  DEFAULT_SYNC_HOST,
  isSafeChaoxingUrl,
  type AdapterId,
  type BilibiliImportByUrlPayload,
  type BilibiliProgressPayload,
  type ChaoxingAutoLoginPayloadRequest,
  type ChaoxingAutoLoginPayloadResponse,
  type ChaoxingAutoLoginReportPayload,
  type PingPayload,
  type SyncLogEntry,
  type SyncServerState,
  type TaskUpsertPayload,
} from '@workingtable/shared';
import { fetchBilibiliCoursePreview } from '../bilibili/parser.js';
import type { WorkingTableDatabase } from '../db/database.js';

const MAX_BODY_BYTES = 2 * 1024 * 1024;

export interface ChaoxingAuthServerProvider {
  buildEncryptedAutoLoginPayload(
    request: ChaoxingAutoLoginPayloadRequest,
    options: {
      chaoxingAdapterEnabled: boolean;
      pendingJumpUrl: string | null;
    }
  ): ChaoxingAutoLoginPayloadResponse;
}

export interface LocalSyncServerOptions {
  portOverride?: number;
  chaoxingAuthProvider?: ChaoxingAuthServerProvider;
}

class HttpPayloadError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class LocalSyncServer extends EventEmitter {
  private readonly db: WorkingTableDatabase;
  private readonly portOverride?: number;
  private readonly chaoxingAuthProvider?: ChaoxingAuthServerProvider;
  private server: Server | null = null;
  private enabled: boolean;
  private running = false;
  private port: number;
  private token: string;
  private lastError: string | null = null;
  private lastSyncAt: string | null = null;
  private pendingChaoxingJump: { url: string; createdAt: number } | null = null;

  constructor(db: WorkingTableDatabase, options: LocalSyncServerOptions = {}) {
    super();
    this.db = db;
    this.portOverride = options.portOverride;
    this.chaoxingAuthProvider = options.chaoxingAuthProvider;
    const settings = db.getSettings();
    this.enabled = settings.syncServerEnabled;
    this.port = options.portOverride ?? settings.syncServerPort;
    this.token = settings.syncServerToken;
  }

  recordChaoxingJump(url: string): void {
    if (!isSafeChaoxingUrl(url)) return;
    this.pendingChaoxingJump = { url: url.trim(), createdAt: Date.now() };
  }

  consumePendingChaoxingJump(ttlMs = 30_000): string | null {
    const pending = this.pendingChaoxingJump;
    if (!pending) return null;
    this.pendingChaoxingJump = null;
    if (Date.now() - pending.createdAt > ttlMs) {
      return null;
    }
    return isSafeChaoxingUrl(pending.url) ? pending.url : null;
  }

  getState(): SyncServerState {
    return {
      enabled: this.enabled,
      running: this.running,
      host: DEFAULT_SYNC_HOST,
      port: this.port,
      token: this.token,
      lastError: this.lastError,
      lastSyncAt: this.lastSyncAt,
    };
  }

  async start(): Promise<SyncServerState> {
    if (this.server && this.running) {
      return this.getState();
    }

    const settings = this.db.getSettings();
    this.token = settings.syncServerToken;
    const targetPort = this.portOverride ?? settings.syncServerPort;
    this.port = targetPort;
    this.lastError = null;

    const srv = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve) => {
      const onError = (err: NodeJS.ErrnoException) => {
        srv.removeListener('listening', onListening);
        this.server = null;
        this.running = false;
        this.lastError =
          err.code === 'EADDRINUSE'
            ? `端口 ${targetPort} 已被占用，请在设置中更换其他端口。`
            : err.message;
        resolve();
      };

      const onListening = () => {
        srv.removeListener('error', onError);
        const addr = srv.address() as AddressInfo | null;
        if (addr && typeof addr.port === 'number') {
          this.port = addr.port;
        }
        this.server = srv;
        this.running = true;
        this.lastError = null;
        resolve();
      };

      srv.once('error', onError);
      srv.once('listening', onListening);
      srv.listen(targetPort, DEFAULT_SYNC_HOST);
    });

    this.emit('state-changed', this.getState());
    return this.getState();
  }

  async stop(): Promise<SyncServerState> {
    const srv = this.server;
    this.server = null;
    this.running = false;
    this.lastError = null;

    if (srv) {
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
        srv.closeAllConnections?.();
      });
    }

    this.emit('state-changed', this.getState());
    return this.getState();
  }

  async setEnabled(enabled: boolean): Promise<SyncServerState> {
    this.enabled = enabled;
    this.db.updateSettings({ syncServerEnabled: enabled });
    if (enabled) {
      return this.start();
    }
    return this.stop();
  }

  async updatePort(port: number): Promise<SyncServerState> {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error('端口号必须是 1024 到 65535 之间的整数');
    }
    this.db.updateSettings({ syncServerPort: port });
    this.port = port;
    if (this.enabled) {
      await this.stop();
      return this.start();
    }
    this.emit('state-changed', this.getState());
    return this.getState();
  }

  refreshToken(): SyncServerState {
    this.token = this.db.regenerateSyncToken();
    this.emit('state-changed', this.getState());
    return this.getState();
  }

  private applyCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
    const origin = req.headers.origin;
    if (
      typeof origin === 'string' &&
      (origin.startsWith('chrome-extension://') || origin.startsWith('edge-extension://'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  private isAuthorized(req: IncomingMessage): boolean {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return false;
    }
    const incoming = authHeader.slice('Bearer '.length).trim();
    if (!incoming || !this.token) {
      return false;
    }
    const expectedBuf = Buffer.from(this.token, 'utf8');
    const actualBuf = Buffer.from(incoming, 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  private sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
    const payload = JSON.stringify(body);
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(payload);
  }

  private async readJsonBody<T>(req: IncomingMessage): Promise<T> {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        throw new HttpPayloadError(413, 'Payload Too Large');
      }
      chunks.push(buf);
    }

    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) {
      return {} as T;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new HttpPayloadError(400, 'Invalid JSON body');
    }
  }

  private isAdapterEnabled(adapterId: AdapterId): boolean {
    const adapters = this.db.getSettings().adapters;
    return Boolean(adapters[adapterId]);
  }

  private recordLogAndEmit(entry: {
    source: string;
    eventType: SyncLogEntry['eventType'];
    itemCount: number;
    summary: string;
  }): SyncLogEntry {
    const created = this.db.addSyncLog(entry);
    this.lastSyncAt = created.createdAt;
    this.emit('sync-log', created);
    this.emit('state-changed', this.getState());
    return created;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    this.applyCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${DEFAULT_SYNC_HOST}`);
    const pathname = url.pathname;

    if (!pathname.startsWith('/api/')) {
      this.sendJson(res, 404, { ok: false, error: 'Not Found' });
      return;
    }

    if (!this.isAuthorized(req)) {
      this.sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      return;
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        this.sendJson(res, 200, {
          ok: true,
          app: 'workingtable',
          version: APP_VERSION,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/ping') {
        const body = await this.readJsonBody<PingPayload>(req);
        const source = body.source?.trim() || 'extension';
        const message = body.message?.trim() || '连接测试成功';
        const log = this.recordLogAndEmit({
          source,
          eventType: 'ping',
          itemCount: 1,
          summary: message,
        });
        this.sendJson(res, 200, { ok: true, receivedAt: log.createdAt });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/sync/tasks') {
        const body = await this.readJsonBody<Partial<TaskUpsertPayload>>(req);
        if (!body.source || !Array.isArray(body.items)) {
          this.sendJson(res, 400, { ok: false, error: 'Missing source or items array' });
          return;
        }
        if (
          (body.source === 'chaoxing' ||
            body.source === 'zhihuishu' ||
            body.source === 'icourse163') &&
          !this.isAdapterEnabled(body.source)
        ) {
          this.sendJson(res, 403, {
            ok: false,
            error: '该平台同步适配器已在桌面端「同步与设置」中关闭',
          });
          return;
        }
        const result = this.db.upsertExternalTasks(body.source, body.items);
        const removedPart =
          result.removed > 0 ? `，清理 ${result.removed} 条已过期` : '';
        this.recordLogAndEmit({
          source: body.source,
          eventType: 'tasks_upsert',
          itemCount: body.items.length,
          summary: `同步 ${body.items.length} 条任务（新增 ${result.inserted}，更新 ${result.updated}${removedPart}）`,
        });
        this.emit('tasks-updated');
        this.sendJson(res, 200, {
          ok: true,
          inserted: result.inserted,
          updated: result.updated,
          ...(result.removed > 0 ? { removed: result.removed } : {}),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/sync/bilibili/whitelist') {
        if (!this.isAdapterEnabled('bilibili')) {
          this.sendJson(res, 200, { ok: true, bvids: [] });
          return;
        }
        const bvids = this.db.getBilibiliWhitelist();
        this.sendJson(res, 200, { ok: true, bvids });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/sync/bilibili/progress') {
        if (!this.isAdapterEnabled('bilibili')) {
          this.sendJson(res, 403, {
            ok: false,
            error: 'B 站网课同步适配器已在桌面端「同步与设置」中关闭',
          });
          return;
        }
        const body = await this.readJsonBody<Partial<BilibiliProgressPayload>>(req);
        if (
          typeof body.bvid !== 'string' ||
          typeof body.pageNumber !== 'number' ||
          typeof body.watchedSec !== 'number' ||
          typeof body.durationSec !== 'number'
        ) {
          this.sendJson(res, 400, { ok: false, error: 'Invalid bilibili progress payload' });
          return;
        }
        const payload: BilibiliProgressPayload = {
          bvid: body.bvid,
          pageNumber: body.pageNumber,
          watchedSec: body.watchedSec,
          durationSec: body.durationSec,
          title: body.title,
        };
        const result = this.db.recordBilibiliProgress(payload);
        this.recordLogAndEmit({
          source: 'bilibili',
          eventType: 'bilibili_progress',
          itemCount: result.matched ? 1 : 0,
          summary: result.matched
            ? `更新 ${payload.bvid} P${payload.pageNumber} 进度 (${Math.round(payload.watchedSec)}s)`
            : `忽略未加入网课的视频 ${payload.bvid} P${payload.pageNumber}`,
        });
        if (result.matched) {
          this.emit('bilibili-updated');
        }
        this.sendJson(res, 200, {
          ok: true,
          matched: result.matched,
          completed: result.completed,
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/sync/bilibili/import') {
        if (!this.isAdapterEnabled('bilibili')) {
          this.sendJson(res, 403, {
            ok: false,
            error: 'B 站网课同步适配器已在桌面端「同步与设置」中关闭',
          });
          return;
        }
        const body = await this.readJsonBody<Partial<BilibiliImportByUrlPayload>>(req);
        let courseInput = body.course;
        if (!courseInput && typeof body.url === 'string' && body.url.trim()) {
          const preview = await fetchBilibiliCoursePreview(body.url.trim());
          courseInput =
            body.preferCollection !== false && preview.collection
              ? preview.collection
              : preview.primary;
        }
        if (!courseInput || !courseInput.bvid || !Array.isArray(courseInput.episodes)) {
          this.sendJson(res, 400, { ok: false, error: 'Missing url or valid course payload' });
          return;
        }

        const savedCourse = this.db.upsertBilibiliCourse(courseInput);
        this.recordLogAndEmit({
          source: 'bilibili',
          eventType: 'bilibili_course_import',
          itemCount: savedCourse.episodes.length,
          summary: `导入 B 站网课「${savedCourse.title}」（${savedCourse.episodes.length} 集）`,
        });
        this.emit('bilibili-updated');
        this.sendJson(res, 200, { ok: true, course: savedCourse });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/chaoxing/login-payload') {
        const body = await this.readJsonBody<Partial<ChaoxingAutoLoginPayloadRequest>>(req);
        if (!this.chaoxingAuthProvider) {
          this.sendJson(res, 200, {
            ok: true,
            enabled: false,
            hasCredentials: false,
            credentialVersion: 0,
            fid: '-1',
            reason: '桌面端尚未初始化学习通自动登录服务',
          } satisfies ChaoxingAutoLoginPayloadResponse);
          return;
        }
        const pendingJumpUrl = this.consumePendingChaoxingJump();
        const payload = this.chaoxingAuthProvider.buildEncryptedAutoLoginPayload(
          {
            transferKey: typeof body.transferKey === 'string' ? body.transferKey : undefined,
            currentUrl: typeof body.currentUrl === 'string' ? body.currentUrl : undefined,
            referUrl: typeof body.referUrl === 'string' ? body.referUrl : undefined,
          },
          {
            chaoxingAdapterEnabled: this.isAdapterEnabled('chaoxing'),
            pendingJumpUrl,
          }
        );
        this.sendJson(res, 200, payload);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/chaoxing/report') {
        const body = await this.readJsonBody<Partial<ChaoxingAutoLoginReportPayload>>(req);
        const success = Boolean(body.success);
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        this.recordLogAndEmit({
          source: 'chaoxing',
          eventType: 'chaoxing_auto_login',
          itemCount: success ? 1 : 0,
          summary: success
            ? '浏览器自动登录学习通成功，已持久化 Cookie'
            : `浏览器自动登录学习通已降级：${reason || '请手动或扫码登录'}`,
        });
        this.sendJson(res, 200, { ok: true });
        return;
      }

      this.sendJson(res, 404, { ok: false, error: 'Not Found' });
    } catch (err) {
      if (err instanceof HttpPayloadError) {
        this.sendJson(res, err.statusCode, { ok: false, error: err.message });
        return;
      }
      this.sendJson(res, 500, { ok: false, error: 'Internal Server Error' });
    }
  }
}
