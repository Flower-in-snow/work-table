import crypto from 'node:crypto';
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { CHAOXING_DEFAULT_TRANSFER_KEY } from '@workingtable/shared';
import { ChaoxingDesktopClient } from '../electron/chaoxing/client.js';
import { SimpleCookieJar } from '../electron/chaoxing/cookieJar.js';
import { encryptChaoxingAes, maskPhoneNumber } from '../electron/chaoxing/crypto.js';
import { ChaoxingAccountVault, type SecretCipher } from '../electron/chaoxing/vault.js';
import { WorkingTableDatabase } from '../electron/db/database.js';
import { LocalSyncServer } from '../electron/sync/syncServer.js';

function decryptChaoxingAes(cipherBase64: string, key = CHAOXING_DEFAULT_TRANSFER_KEY): string {
  const keyBuf = Buffer.from(key, 'utf8');
  const decipher = crypto.createDecipheriv('aes-128-cbc', keyBuf, keyBuf);
  decipher.setAutoPadding(true);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherBase64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function createMockCipher(available = true): SecretCipher {
  const key = crypto.createHash('sha256').update('workingtable-unit-test-cipher').digest();
  const iv = Buffer.alloc(16, 7);
  return {
    isAvailable: () => available,
    encrypt: (plain) => {
      const c = crypto.createCipheriv('aes-256-cbc', key, iv);
      return Buffer.concat([c.update(plain, 'utf8'), c.final()]).toString('base64');
    },
    decrypt: (encoded) => {
      const d = crypto.createDecipheriv('aes-256-cbc', key, iv);
      return Buffer.concat([d.update(Buffer.from(encoded, 'base64')), d.final()]).toString('utf8');
    },
  };
}

function getSafeFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (candidate: number) => {
      if (candidate > 29999) {
        reject(new Error('No free port found'));
        return;
      }
      const srv = net.createServer();
      srv.once('error', () => tryPort(candidate + 1));
      srv.once('listening', () => {
        srv.close(() => resolve(candidate));
      });
      srv.listen(candidate, '127.0.0.1');
    };
    tryPort(26500 + Math.floor(Math.random() * 1000));
  });
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const fn of cleanups.splice(0)) {
    await fn();
  }
});

describe('Chaoxing crypto & vault security', () => {
  it('encrypts with AES-128-CBC matching Chaoxing transferKey and masks phone numbers', () => {
    const cipher1 = encryptChaoxingAes('13800138000');
    expect(decryptChaoxingAes(cipher1)).toBe('13800138000');

    const customKey = 'AbCdEf1234567890';
    const cipher2 = encryptChaoxingAes('MyP@ssw0rd!', customKey);
    expect(decryptChaoxingAes(cipher2, customKey)).toBe('MyP@ssw0rd!');

    // Invalid key length safely falls back to default key
    const cipher3 = encryptChaoxingAes('fallback-test', 'short');
    expect(decryptChaoxingAes(cipher3, CHAOXING_DEFAULT_TRANSFER_KEY)).toBe('fallback-test');

    expect(maskPhoneNumber('13812345678')).toBe('138****5678');
    expect(maskPhoneNumber('12345')).toBe('1***5');
  });

  it('encrypts credentials in vault, excludes secrets from JSON backup, and never leaks plaintext payload', async () => {
    const db = await WorkingTableDatabase.open();
    cleanups.push(async () => db.close());

    const vault = new ChaoxingAccountVault(db, createMockCipher(true));
    expect(vault.getStatus().hasCredentials).toBe(false);

    const saved = vault.saveAccount({
      phone: '13987654321',
      password: 'SuperSecretPassword!42',
      autoLoginEnabled: true,
      autoSyncOnLaunch: true,
    });
    expect(saved.hasCredentials).toBe(true);
    expect(saved.maskedPhone).toBe('139****4321');
    expect(saved.credentialVersion).toBe(1);
    expect(saved.autoSyncOnLaunch).toBe(true);

    // Backup export MUST NOT contain plaintext phone, password, or vault key
    const backupJson = JSON.stringify(db.exportBackup());
    expect(backupJson).not.toContain('13987654321');
    expect(backupJson).not.toContain('SuperSecretPassword!42');
    expect(backupJson).not.toContain('chaoxing_vault_encrypted_v1');

    // Encrypted login payload uses requested transferKey and validates safe target URLs
    const customKey = '1234567890abcdef';
    const payload = vault.buildEncryptedAutoLoginPayload(
      {
        transferKey: customKey,
        referUrl: 'https://evil.example.com/steal',
      },
      {
        chaoxingAdapterEnabled: true,
        pendingJumpUrl: 'https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=9&workId=88',
      }
    );

    expect(payload.enabled).toBe(true);
    expect(payload.hasCredentials).toBe(true);
    expect(payload.fromWorkingTableJump).toBe(true);
    expect(payload.targetUrl).toBe(
      'https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=9&workId=88'
    );
    expect(JSON.stringify(payload)).not.toContain('SuperSecretPassword!42');
    expect(decryptChaoxingAes(payload.unameEncrypted!, customKey)).toBe('13987654321');
    expect(decryptChaoxingAes(payload.passwordEncrypted!, customKey)).toBe(
      'SuperSecretPassword!42'
    );

    // Unsafe referUrl without pendingJump falls back to i.chaoxing.com
    const safeFallback = vault.buildEncryptedAutoLoginPayload(
      { referUrl: 'https://chaoxing.com.attacker.org/phish' },
      { chaoxingAdapterEnabled: true, pendingJumpUrl: null }
    );
    expect(safeFallback.targetUrl).toBe('https://i.chaoxing.com');
    expect(safeFallback.fromWorkingTableJump).toBe(false);

    // Clearing wipes credentials and bumps version
    const cleared = vault.clearCredentials();
    expect(cleared.hasCredentials).toBe(false);
    expect(cleared.maskedPhone).toBeNull();
    expect(cleared.credentialVersion).toBe(2);
    expect(vault.getDecryptedCredentials()).toBeNull();
  });

  it('refuses to save credentials if OS safeStorage encryption is unavailable', async () => {
    const db = await WorkingTableDatabase.open();
    cleanups.push(async () => db.close());

    const vault = new ChaoxingAccountVault(db, createMockCipher(false));
    expect(() =>
      vault.saveAccount({ phone: '13800001111', password: 'secret' })
    ).toThrow(/safeStorage/);
  });
});

describe('SimpleCookieJar', () => {
  it('stores domain/path cookies, handles Expires commas, and removes Max-Age=0 cookies', () => {
    const jar = new SimpleCookieJar();
    const h = new Headers();
    h.append('set-cookie', '_uid=9988; Domain=.chaoxing.com; Path=/; Expires=Wed, 21 Oct 2099 07:28:00 GMT');
    h.append('set-cookie', 'vc3=tokenXYZ; Domain=.chaoxing.com; Path=/; HttpOnly; Secure');
    h.append('set-cookie', 'hostonly=abc; Path=/');

    jar.storeFromResponse('https://passport2.chaoxing.com/fanyalogin', h);
    expect(jar.hasChaoxingAuthCookies()).toBe(true);

    const moocCookie = jar.getCookieHeader('https://mooc1.chaoxing.com/mooc2/work/list');
    expect(moocCookie).toContain('_uid=9988');
    expect(moocCookie).toContain('vc3=tokenXYZ');
    expect(moocCookie).not.toContain('hostonly=abc');

    const del = new Headers();
    del.append('set-cookie', 'vc3=; Domain=.chaoxing.com; Path=/; Max-Age=0');
    jar.storeFromResponse('https://passport2.chaoxing.com/logout', del);
    expect(jar.hasChaoxingAuthCookies()).toBe(false);
  });
});

describe('ChaoxingDesktopClient & LocalSyncServer auto-login endpoints', () => {
  it('logs in, fetches courses, handles 302 redirects & session expiry relogin, and parses homework', async () => {
    let loginCount = 0;
    let firstCourseListExpired = true;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const cookie = headers.get('cookie') ?? '';

      if (url.startsWith('https://passport2.chaoxing.com/login')) {
        return new Response('<script>var transferKey = "u2oh6Vu^HWe4_AES";</script>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }

      if (url === 'https://passport2.chaoxing.com/fanyalogin') {
        loginCount += 1;
        const params = new URLSearchParams(String(init?.body ?? ''));
        const uname = decryptChaoxingAes(params.get('uname') ?? '');
        const pwd = decryptChaoxingAes(params.get('password') ?? '');
        expect(uname).toBe('13800138000');
        expect(pwd).toBe('pass1234');

        const resHeaders = new Headers({ 'content-type': 'application/json' });
        resHeaders.append('set-cookie', '_uid=777; Domain=.chaoxing.com; Path=/');
        resHeaders.append('set-cookie', 'vc3=validToken; Domain=.chaoxing.com; Path=/');
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: resHeaders,
        });
      }

      if (url.includes('/mooc2-ans/visit/courselistdata')) {
        expect(cookie).toContain('vc3=validToken');
        if (firstCourseListExpired) {
          firstCourseListExpired = false;
          return new Response('', {
            status: 302,
            headers: { location: 'https://passport2.chaoxing.com/login?refer=https://i.chaoxing.com' },
          });
        }
        return new Response(
          `<ul>
            <li class="course" courseid="501" clazzid="601" cpi="701">
              <a href="https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=501&amp;clazzid=601&amp;cpi=701">
                <span class="course-name" title="操作系统原理">操作系统原理</span>
              </a>
              <p class="line2">王教授</p>
              <p>开课时间：2026-09-01</p>
            </li>
          </ul>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }

      if (url.includes('/visit/stucoursemiddle')) {
        const resHeaders = new Headers({
          location: 'https://mooc2-ans.chaoxing.com/mycourse/stu?courseId=501&clazzid=601&cpi=701',
        });
        resHeaders.append('set-cookie', 'route=node2; Domain=.chaoxing.com; Path=/');
        return new Response('', { status: 302, headers: resHeaders });
      }

      if (url.includes('/mycourse/stu')) {
        expect(cookie).toContain('route=node2');
        return new Response(
          `<input type="hidden" id="workEnc" value="enc501" />`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }

      if (url.includes('/mooc2/work/list')) {
        expect(url).toContain('enc=enc501');
        return new Response(
          `<div class="bottomList"><ul>
            <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=501&amp;workId=9001">
              <p class="overHidden2">实验四：进程调度</p>
              <p class="status">未交</p>
              <div class="time"><span>剩余 6小时</span></div>
            </li>
          </ul></div>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }

      return new Response('Not Found', { status: 404 });
    };

    const client = new ChaoxingDesktopClient({
      fetchFn: mockFetch,
      delayFn: async () => {},
      throttleMs: 0,
    });

    const courses = await client.fetchCourses({ phone: '13800138000', password: 'pass1234' });
    expect(loginCount).toBe(2); // Initial login + auto-relogin after simulated 302 expiry
    expect(courses).toHaveLength(1);
    expect(courses[0]).toMatchObject({
      courseId: '501',
      clazzId: '601',
      courseName: '操作系统原理',
      teacherName: '王教授',
    });

    const synced = await client.syncCourses(courses, {
      phone: '13800138000',
      password: 'pass1234',
    });
    expect(synced.items).toHaveLength(1);
    expect(synced.items[0]).toMatchObject({
      externalId: 'chaoxing-501-9001',
      title: '实验四：进程调度',
      courseName: '操作系统原理',
      status: 'todo',
      url: 'https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=501&workId=9001',
    });
  });

  it('circuit-breaks immediately on anti-spider verification and clears tainted session', async () => {
    let loginCount = 0;
    const requestedCourseIds: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.startsWith('https://passport2.chaoxing.com/login')) {
        return new Response('<script>var transferKey = "u2oh6Vu^HWe4_AES";</script>', { status: 200 });
      }
      if (url === 'https://passport2.chaoxing.com/fanyalogin') {
        loginCount += 1;
        const resHeaders = new Headers({ 'content-type': 'application/json' });
        resHeaders.append('set-cookie', '_uid=777; Domain=.chaoxing.com; Path=/');
        resHeaders.append('set-cookie', `vc3=token-${loginCount}; Domain=.chaoxing.com; Path=/`);
        return new Response(JSON.stringify({ status: true }), { status: 200, headers: resHeaders });
      }

      if (url.includes('/visit/stucoursemiddle')) {
        const cid = new URL(url).searchParams.get('courseid') ?? '';
        requestedCourseIds.push(cid);
        if (cid === '2') {
          return new Response('', {
            status: 302,
            headers: { location: 'https://mooc1.chaoxing.com/antispiderShowVerify.ac?refer=test' },
          });
        }
        return new Response(`<input type="hidden" id="workEnc" value="enc${cid}" />`, { status: 200 });
      }

      if (url.includes('antispiderShowVerify.ac')) {
        return new Response('<html><title>安全验证</title><body>您的访问过于频繁，请完成安全验证</body></html>', {
          status: 200,
        });
      }

      if (url.includes('/mooc2/work/list')) {
        return new Response(
          `<div class="bottomList"><ul>
            <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=1&amp;workId=101">
              <p class="overHidden2">第一次作业</p>
              <p class="status">未交</p>
            </li>
          </ul></div>`,
          { status: 200 }
        );
      }

      return new Response('Not Found', { status: 404 });
    };

    const client = new ChaoxingDesktopClient({
      fetchFn: mockFetch,
      delayFn: async () => {},
      throttleMs: 0,
    });

    const courses = ['1', '2', '3'].map((id) => ({
      courseId: id,
      clazzId: `c${id}`,
      cpi: '999',
      courseName: `课程${id}`,
      teacherName: '',
      openTime: '',
      courseUrl: `https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=${id}&clazzid=c${id}&cpi=999`,
    }));

    const synced = await client.syncCourses(courses, { phone: '13800138000', password: 'pass1234' });
    expect(synced.abortedByRateLimit).toBe(true);
    expect(synced.items).toHaveLength(1);
    expect(requestedCourseIds).toEqual(['1', '2']); // Course 3 MUST NOT be fetched after circuit-break
    expect(synced.courseResults).toHaveLength(3);
    expect(synced.courseResults[0].error).toBeUndefined();
    expect(synced.courseResults[1].errorCode).toBe('rate_limited');
    expect(synced.courseResults[2].errorCode).toBe('rate_limited');

    // Next sync should perform a fresh login because tainted cookies were cleared
    await client.syncCourses([courses[0]], { phone: '13800138000', password: 'pass1234' });
    expect(loginCount).toBe(2);
  });

  it('auto-recovers via fresh login when reused session receives invalid work page or JS login redirect', async () => {
    let loginCount = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const cookie = new Headers(init?.headers).get('cookie') ?? '';

      if (url.startsWith('https://passport2.chaoxing.com/login')) {
        return new Response('<script>var transferKey = "u2oh6Vu^HWe4_AES";</script>', { status: 200 });
      }
      if (url === 'https://passport2.chaoxing.com/fanyalogin') {
        loginCount += 1;
        const resHeaders = new Headers({ 'content-type': 'application/json' });
        resHeaders.append('set-cookie', '_uid=777; Domain=.chaoxing.com; Path=/');
        resHeaders.append('set-cookie', `vc3=session-${loginCount}; Domain=.chaoxing.com; Path=/`);
        return new Response(JSON.stringify({ status: true }), { status: 200, headers: resHeaders });
      }
      if (url.includes('/visit/stucoursemiddle')) {
        return new Response(`<input type="hidden" id="workEnc" value="enc10" />`, { status: 200 });
      }
      if (url.includes('/mooc2/work/list')) {
        // Simulate stale session-1 returning an unrecognized HTML page on second sync
        if (cookie.includes('vc3=session-1')) {
          return new Response('<html><title>系统提示</title><body>参数错误</body></html>', { status: 200 });
        }
        return new Response(
          `<div class="bottomList"><ul>
            <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=10&amp;workId=555">
              <p class="overHidden2">恢复后拉取到的作业</p>
              <p class="status">未交</p>
            </li>
          </ul></div>`,
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const client = new ChaoxingDesktopClient({
      fetchFn: mockFetch,
      delayFn: async () => {},
      throttleMs: 0,
    });

    // Establish initial session-1
    const loginRes = await client.login({ phone: '13800138000', password: 'pass1234' });
    expect(loginRes.ok).toBe(true);
    expect(loginCount).toBe(1);

    const synced = await client.syncCourses(
      [
        {
          courseId: '10',
          clazzId: '20',
          cpi: '30',
          courseName: '信号与系统',
          teacherName: '',
          openTime: '',
          courseUrl: 'https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=10&clazzid=20&cpi=30',
        },
      ],
      { phone: '13800138000', password: 'pass1234' }
    );

    expect(loginCount).toBe(2); // Automatically refreshed stale session once
    expect(synced.items).toHaveLength(1);
    expect(synced.items[0].title).toBe('恢复后拉取到的作业');
    expect(synced.courseResults[0].error).toBeUndefined();
  });

  it('probes detail pages for undated todo homework to detect expired ranges and fill real deadlines', async () => {
    const futureYear = new Date().getFullYear() + 1;
    const pastYear = new Date().getFullYear() - 1;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.startsWith('https://passport2.chaoxing.com/login')) {
        return new Response('<script>var transferKey = "u2oh6Vu^HWe4_AES";</script>', { status: 200 });
      }
      if (url === 'https://passport2.chaoxing.com/fanyalogin') {
        const resHeaders = new Headers({ 'content-type': 'application/json' });
        resHeaders.append('set-cookie', '_uid=777; Domain=.chaoxing.com; Path=/');
        resHeaders.append('set-cookie', 'vc3=validToken; Domain=.chaoxing.com; Path=/');
        return new Response(JSON.stringify({ status: true }), { status: 200, headers: resHeaders });
      }
      if (url.includes('/visit/stucoursemiddle')) {
        return new Response(`<input type="hidden" id="workEnc" value="enc88" />`, { status: 200 });
      }
      if (url.includes('/mooc2/work/list')) {
        return new Response(
          `<div class="bottomList"><ul>
            <li data="https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=266&amp;workId=57694277&amp;enc=aaa">
              <p class="overHidden2">实验2 二极管极性的判别及直流稳压电源电路(副本)</p>
              <p class="status fl">未交</p>
            </li>
            <li data="https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=266&amp;workId=57694278&amp;enc=bbb">
              <p class="overHidden2">实验9 隐含截止时间作业</p>
              <p class="status fl">未交</p>
            </li>
          </ul></div>`,
          { status: 200 }
        );
      }
      if (url.includes('workId=57694277')) {
        return new Response(
          `<html><body>
            <h2>实验2 二极管极性的判别及直流稳压电源电路(副本)</h2>
            <p>题量: 5 满分: 100 作答时间: ${pastYear}-11-02 08:00 至 ${pastYear}-11-16 08:00</p>
          </body></html>`,
          { status: 200 }
        );
      }
      if (url.includes('workId=57694278')) {
        return new Response(
          `<html><body>
            <h2>实验9 隐含截止时间作业</h2>
            <p>题量: 3 满分: 100 作答时间: ${futureYear}-01-02 08:00 至 ${futureYear}-01-20 23:59</p>
          </body></html>`,
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const client = new ChaoxingDesktopClient({
      fetchFn: mockFetch,
      delayFn: async () => {},
      throttleMs: 0,
    });

    const synced = await client.syncCourses(
      [
        {
          courseId: '266',
          clazzId: '153',
          cpi: '498',
          courseName: '模拟电子技术实验',
          teacherName: '',
          openTime: '',
          courseUrl: 'https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=266&clazzid=153&cpi=498',
        },
      ],
      { phone: '13800138000', password: 'pass1234' }
    );

    expect(synced.items).toHaveLength(2);
    const exp2 = synced.items.find((i) => i.externalId === 'chaoxing-266-57694277');
    const exp9 = synced.items.find((i) => i.externalId === 'chaoxing-266-57694278');
    expect(exp2?.expired).toBe(true);
    expect(exp2?.dueAt).not.toBeNull();
    expect(exp9?.expired).toBeUndefined();
    expect(exp9?.dueAt).not.toBeNull();
    expect(new Date(exp9!.dueAt!).getFullYear()).toBe(futureYear);
  });

  it('serves encrypted auto-login payload with single-use pending jump URL and logs auto-login reports', async () => {
    const db = await WorkingTableDatabase.open();
    const vault = new ChaoxingAccountVault(db, createMockCipher(true));
    vault.saveAccount({ phone: '13611112222', password: 'SecretLogin#9' });

    const port = await getSafeFreePort();
    const server = new LocalSyncServer(db, {
      portOverride: port,
      chaoxingAuthProvider: vault,
    });
    cleanups.push(async () => {
      await server.stop();
      db.close();
    });

    const state = await server.start();
    const baseUrl = `http://${state.host}:${state.port}`;
    const token = state.token;

    // Unauthenticated rejected
    const unauth = await fetch(`${baseUrl}/api/auth/chaoxing/login-payload`, {
      method: 'POST',
    });
    expect(unauth.status).toBe(401);

    // Record desktop jump -> first request consumes it
    server.recordChaoxingJump('https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=1&workId=2');

    const res1 = await fetch(`${baseUrl}/api/auth/chaoxing/login-payload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ referUrl: 'https://i.chaoxing.com' }),
    });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as {
      ok: boolean;
      enabled: boolean;
      fromWorkingTableJump: boolean;
      targetUrl: string;
      unameEncrypted: string;
      passwordEncrypted: string;
    };
    expect(body1.ok).toBe(true);
    expect(body1.enabled).toBe(true);
    expect(body1.fromWorkingTableJump).toBe(true);
    expect(body1.targetUrl).toBe(
      'https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=1&workId=2'
    );
    expect(decryptChaoxingAes(body1.unameEncrypted)).toBe('13611112222');
    expect(decryptChaoxingAes(body1.passwordEncrypted)).toBe('SecretLogin#9');

    // Second request no longer consumes the already-used pending jump
    const res2 = await fetch(`${baseUrl}/api/auth/chaoxing/login-payload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ referUrl: 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction' }),
    });
    const body2 = (await res2.json()) as { fromWorkingTableJump: boolean; targetUrl: string };
    expect(body2.fromWorkingTableJump).toBe(false);
    expect(body2.targetUrl).toBe('https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction');

    // Audit report writes sync_logs entry
    const repRes = await fetch(`${baseUrl}/api/auth/chaoxing/report`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ success: true }),
    });
    expect(repRes.status).toBe(200);
    expect(db.listSyncLogs(5)[0]?.eventType).toBe('chaoxing_auto_login');
  });
});
