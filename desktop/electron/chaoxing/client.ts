import {
  CHAOXING_DEFAULT_TRANSFER_KEY,
  extractChaoxingTransferKey,
  extractChaoxingWorkListCandidates,
  extractHtmlRedirectUrl,
  getChaoxingCourseKey,
  isValidChaoxingWorkListHtml,
  parseChaoxingCourseListHtml,
  parseChaoxingWorkListHtml,
  type ChaoxingCourseSummary,
  type ChaoxingCourseSyncItemResult,
  type ChaoxingDesktopSyncProgress,
  type ChaoxingLoginTestResult,
  type ExternalTaskInput,
} from '@workingtable/shared';
import { SimpleCookieJar } from './cookieJar.js';
import { encryptChaoxingAes } from './crypto.js';
import type { ChaoxingCredentials } from './vault.js';

const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export type FetchLike = typeof fetch;

export interface ChaoxingDesktopClientOptions {
  fetchFn?: FetchLike;
  delayFn?: (ms: number) => Promise<void>;
  throttleMs?: number;
}

interface ManagedResponse {
  status: number;
  ok: boolean;
  url: string;
  headers: Headers;
  text: () => Promise<string>;
}

function defaultDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPassportLoginUrl(rawUrl: string): boolean {
  return /passport2\.chaoxing\.com\/(?:login|newlogin|mlogin)/i.test(rawUrl);
}

function looksLikeLoginPageHtml(html: string): boolean {
  return (
    /<title>\s*用户登录\s*<\/title>/i.test(html) ||
    /passport2\.chaoxing\.com\/fanyalogin/i.test(html)
  );
}

export class ChaoxingDesktopClient {
  private readonly fetchFn: FetchLike;
  private readonly delayFn: (ms: number) => Promise<void>;
  private readonly throttleMs: number;
  private readonly jar = new SimpleCookieJar();

  constructor(options: ChaoxingDesktopClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.delayFn = options.delayFn ?? defaultDelay;
    this.throttleMs = options.throttleMs ?? 400;
  }

  clearSession(): void {
    this.jar.clear();
  }

  private async fetchWithCookies(
    initialUrl: string,
    init: RequestInit = {},
    maxRedirects = 6
  ): Promise<ManagedResponse> {
    let currentUrl = initialUrl;
    let currentMethod = (init.method ?? 'GET').toUpperCase();
    let currentBody = init.body;
    const baseHeaders = new Headers(init.headers ?? {});
    if (!baseHeaders.has('User-Agent')) {
      baseHeaders.set('User-Agent', DESKTOP_USER_AGENT);
    }

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const headers = new Headers(baseHeaders);
      const cookieHeader = this.jar.getCookieHeader(currentUrl);
      if (cookieHeader) {
        headers.set('Cookie', cookieHeader);
      }

      const res = await this.fetchFn(currentUrl, {
        ...init,
        method: currentMethod,
        body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody,
        headers,
        redirect: 'manual',
      });

      this.jar.storeFromResponse(currentUrl, res.headers);

      const isRedirect = res.status >= 300 && res.status < 400;
      const location = res.headers.get('location');
      if (isRedirect && location && hop < maxRedirects) {
        currentUrl = new URL(location, currentUrl).toString();
        if (res.status === 301 || res.status === 302 || res.status === 303) {
          currentMethod = 'GET';
          currentBody = undefined;
          baseHeaders.delete('Content-Type');
        }
        continue;
      }

      const finalUrl = res.url || currentUrl;
      return {
        status: res.status,
        ok: res.status >= 200 && res.status < 300,
        url: finalUrl,
        headers: res.headers,
        text: () => res.text(),
      };
    }

    throw new Error('学习通请求重定向次数过多');
  }

  async login(
    credentials: ChaoxingCredentials,
    options: { resetJar?: boolean } = {}
  ): Promise<ChaoxingLoginTestResult> {
    const phone = credentials.phone.trim();
    const password = credentials.password;
    if (!phone || !password) {
      return { ok: false, message: '手机号和密码不能为空' };
    }

    if (options.resetJar !== false) {
      this.jar.clear();
    }

    let transferKey = CHAOXING_DEFAULT_TRANSFER_KEY;
    try {
      const loginPageRes = await this.fetchWithCookies(
        'https://passport2.chaoxing.com/login?fid=&newversion=true&refer=https%3A%2F%2Fi.chaoxing.com',
        { method: 'GET' }
      );
      if (loginPageRes.ok) {
        const html = await loginPageRes.text();
        const extracted = extractChaoxingTransferKey(html);
        if (extracted) {
          transferKey = extracted;
        }
      }
    } catch {
      // Fallback to default key
    }

    const body = new URLSearchParams({
      fid: '-1',
      uname: encryptChaoxingAes(phone, transferKey),
      password: encryptChaoxingAes(password, transferKey),
      refer: 'https%3A%2F%2Fi.chaoxing.com',
      t: 'true',
      forbidotherlogin: '0',
      validate: '',
      doubleFactorLogin: '0',
      independentId: '0',
    });

    try {
      const res = await this.fetchWithCookies('https://passport2.chaoxing.com/fanyalogin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Origin: 'https://passport2.chaoxing.com',
          Referer: 'https://passport2.chaoxing.com/login?fid=&newversion=true',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: body.toString(),
      });

      const rawText = await res.text();
      let parsed: { status?: boolean; msg2?: string; mes?: string; msg?: string } | null = null;
      try {
        parsed = JSON.parse(rawText) as {
          status?: boolean;
          msg2?: string;
          mes?: string;
          msg?: string;
        };
      } catch {
        return {
          ok: false,
          message: `学习通登录接口返回异常（HTTP ${res.status}）`,
        };
      }

      if (parsed?.status === true) {
        return {
          ok: true,
          message: '学习通账号验证成功',
        };
      }

      const reason =
        parsed?.msg2?.trim() ||
        parsed?.mes?.trim() ||
        parsed?.msg?.trim() ||
        '登录失败，请检查手机号和密码';
      const needsCaptcha = /(?:验证码|滑块|安全验证|validate|图形验证)/i.test(reason);
      return {
        ok: false,
        message: reason,
        needsCaptcha,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? `网络请求失败：${err.message}` : '学习通登录请求失败',
      };
    }
  }

  private async ensureLoggedIn(credentials: ChaoxingCredentials): Promise<void> {
    if (this.jar.hasChaoxingAuthCookies()) {
      return;
    }
    const result = await this.login(credentials, { resetJar: true });
    if (!result.ok) {
      throw new Error(result.message);
    }
  }

  async fetchCourses(credentials: ChaoxingCredentials): Promise<ChaoxingCourseSummary[]> {
    await this.ensureLoggedIn(credentials);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const attempts: Array<() => Promise<ManagedResponse>> = [
        () =>
          this.fetchWithCookies(
            'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/courselistdata',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                Origin: 'https://mooc2-ans.chaoxing.com',
                Referer: 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction',
                'X-Requested-With': 'XMLHttpRequest',
              },
              body: new URLSearchParams({
                courseType: '1',
                courseFolderId: '0',
                query: '',
                superstarClass: '',
                pageHeader: '0',
              }).toString(),
            }
          ),
        () =>
          this.fetchWithCookies('https://mooc1-1.chaoxing.com/visit/courses', {
            method: 'GET',
            headers: {
              Referer: 'https://i.chaoxing.com/',
            },
          }),
        () =>
          this.fetchWithCookies('https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction', {
            method: 'GET',
            headers: {
              Referer: 'https://i.chaoxing.com/',
            },
          }),
      ];

      let sessionExpired = false;
      for (const run of attempts) {
        try {
          const res = await run();
          if (isPassportLoginUrl(res.url)) {
            sessionExpired = true;
            break;
          }
          if (!res.ok) continue;
          const html = await res.text();
          if (looksLikeLoginPageHtml(html)) {
            sessionExpired = true;
            break;
          }
          const courses = parseChaoxingCourseListHtml(html, res.url);
          if (courses.length > 0) {
            return courses;
          }
        } catch {
          // Try next endpoint
        }
      }

      if (sessionExpired && attempt === 0) {
        const relogin = await this.login(credentials, { resetJar: true });
        if (!relogin.ok) {
          throw new Error(relogin.message);
        }
        continue;
      }

      if (sessionExpired) {
        throw new Error('学习通会话已失效，重新登录后仍被重定向至登录页');
      }
      break;
    }

    return [];
  }

  private async fetchSingleCourseWorksOnce(
    course: ChaoxingCourseSummary
  ): Promise<{ items: ExternalTaskInput[]; error?: string; expired?: boolean }> {
    let currentUrl = course.courseUrl;
    let courseHtml = '';
    let courseBaseUrl = currentUrl;

    for (let hop = 0; hop < 3; hop += 1) {
      const courseRes = await this.fetchWithCookies(currentUrl, {
        method: 'GET',
        headers: {
          Referer: 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/interaction',
        },
      });

      if (isPassportLoginUrl(courseRes.url)) {
        return { items: [], error: '学习通登录态已过期', expired: true };
      }
      if (!courseRes.ok) {
        return { items: [], error: `进入课程失败 (HTTP ${courseRes.status})` };
      }

      courseHtml = await courseRes.text();
      courseBaseUrl = courseRes.url || currentUrl;

      if (looksLikeLoginPageHtml(courseHtml)) {
        return { items: [], error: '学习通登录态已过期', expired: true };
      }

      const htmlRedirect = extractHtmlRedirectUrl(courseHtml, courseBaseUrl);
      if (htmlRedirect && htmlRedirect !== currentUrl) {
        if (isPassportLoginUrl(htmlRedirect)) {
          return { items: [], error: '学习通登录态已过期', expired: true };
        }
        currentUrl = htmlRedirect;
        continue;
      }
      break;
    }

    const candidates = extractChaoxingWorkListCandidates(courseHtml, courseBaseUrl, {
      courseId: course.courseId,
      clazzId: course.clazzId,
      cpi: course.cpi,
    });

    if (candidates.length === 0) {
      return { items: [], error: '未找到作业列表入口（可能无作业模块）' };
    }

    let lastFailure = '作业列表页面无法识别';
    for (const workListUrl of candidates) {
      try {
        const workRes = await this.fetchWithCookies(workListUrl, {
          method: 'GET',
          headers: {
            Referer: courseBaseUrl,
          },
        });

        if (isPassportLoginUrl(workRes.url)) {
          return { items: [], error: '学习通登录态已过期', expired: true };
        }
        if (!workRes.ok) {
          lastFailure = `HTTP ${workRes.status}`;
          continue;
        }

        const workHtml = await workRes.text();
        if (looksLikeLoginPageHtml(workHtml)) {
          return { items: [], error: '学习通登录态已过期', expired: true };
        }
        if (!isValidChaoxingWorkListHtml(workHtml)) {
          lastFailure = '返回页面非有效作业列表';
          continue;
        }

        const items = parseChaoxingWorkListHtml(
          workHtml,
          course.courseName,
          course.courseId,
          workRes.url || workListUrl
        );
        return { items };
      } catch (err) {
        lastFailure = err instanceof Error ? err.message : '网络请求异常';
      }
    }

    return { items: [], error: `获取作业列表失败 (${lastFailure})` };
  }

  async syncCourses(
    courses: ChaoxingCourseSummary[],
    credentials: ChaoxingCredentials,
    onProgress?: (progress: ChaoxingDesktopSyncProgress) => void
  ): Promise<{
    items: ExternalTaskInput[];
    courseResults: ChaoxingCourseSyncItemResult[];
  }> {
    onProgress?.({
      phase: 'logging_in',
      current: 0,
      total: courses.length,
      message: '正在校验学习通会话...',
    });

    await this.ensureLoggedIn(credentials);

    const allTasks: ExternalTaskInput[] = [];
    const courseResults: ChaoxingCourseSyncItemResult[] = [];

    for (let i = 0; i < courses.length; i += 1) {
      const course = courses[i];
      onProgress?.({
        phase: 'fetching_works',
        current: i + 1,
        total: courses.length,
        courseName: course.courseName,
        message: `正在拉取 (${i + 1}/${courses.length})：${course.courseName}`,
      });

      let result = await this.fetchSingleCourseWorksOnce(course);
      if (result.expired) {
        const relogin = await this.login(credentials, { resetJar: true });
        if (!relogin.ok) {
          result = { items: [], error: relogin.message };
        } else {
          result = await this.fetchSingleCourseWorksOnce(course);
        }
      }

      allTasks.push(...result.items);
      courseResults.push({
        courseKey: getChaoxingCourseKey(course),
        courseName: course.courseName,
        count: result.items.length,
        error: result.error,
      });

      if (i < courses.length - 1 && this.throttleMs > 0) {
        await this.delayFn(this.throttleMs);
      }
    }

    onProgress?.({
      phase: 'done',
      current: courses.length,
      total: courses.length,
      message: `已完成 ${courses.length} 门课程拉取`,
    });

    return { items: allTasks, courseResults };
  }
}
