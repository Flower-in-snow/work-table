import {
  CHAOXING_DEFAULT_TRANSFER_KEY,
  computePriorityFromDueAt,
  describeChaoxingUnexpectedPage,
  extractChaoxingTransferKey,
  extractChaoxingWorkListCandidates,
  extractHtmlRedirectUrl,
  getChaoxingCourseKey,
  isChaoxingAntiSpiderResponse,
  isChaoxingLoginHtml,
  isChaoxingLoginUrl,
  isSafeChaoxingUrl,
  isValidChaoxingWorkListHtml,
  parseChaoxingCourseListHtml,
  parseChaoxingWorkDetailHtml,
  parseChaoxingWorkListHtml,
  stripHtmlTags,
  type ChaoxingCourseSummary,
  type ChaoxingCourseSyncErrorCode,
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

const RATE_LIMIT_ERROR_MESSAGE =
  '触发学习通安全验证或访问过于频繁，请稍等几分钟或在浏览器打开学习通完成验证后重试';

export type FetchLike = typeof fetch;

export interface ChaoxingDesktopClientOptions {
  fetchFn?: FetchLike;
  delayFn?: (ms: number) => Promise<void>;
  throttleMs?: number;
  throttleJitterMs?: number;
  maxDetailProbes?: number;
}

interface ManagedResponse {
  status: number;
  ok: boolean;
  url: string;
  headers: Headers;
  text: () => Promise<string>;
}

interface SingleCourseFetchResult {
  items: ExternalTaskInput[];
  workListUrl?: string;
  error?: string;
  errorCode?: ChaoxingCourseSyncErrorCode;
  expired?: boolean;
  rateLimited?: boolean;
}

function defaultDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl.split('?')[0] ?? rawUrl;
  }
}

function logUnexpectedChaoxingPage(
  stage: string,
  courseName: string,
  rawUrl: string,
  status: number,
  html: string
): void {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 60) : '(none)';
  console.warn(
    `[ChaoxingClient] Unexpected page at ${stage} (${courseName}): status=${status} url=${sanitizeUrlForLog(
      rawUrl
    )} title="${title}" len=${html.length}`
  );
}

export class ChaoxingDesktopClient {
  private readonly fetchFn: FetchLike;
  private readonly delayFn: (ms: number) => Promise<void>;
  private readonly throttleMs: number;
  private readonly throttleJitterMs: number;
  private readonly maxDetailProbes: number;
  private readonly jar = new SimpleCookieJar();

  constructor(options: ChaoxingDesktopClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.delayFn = options.delayFn ?? defaultDelay;
    this.throttleMs = options.throttleMs ?? 900;
    this.throttleJitterMs = options.throttleJitterMs ?? (this.throttleMs > 0 ? 400 : 0);
    this.maxDetailProbes = options.maxDetailProbes ?? 8;
  }

  private nextThrottleDelayMs(): number {
    if (this.throttleMs <= 0) return 0;
    if (this.throttleJitterMs <= 0) return this.throttleMs;
    return this.throttleMs + Math.floor(Math.random() * this.throttleJitterMs);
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
          if (isChaoxingLoginUrl(res.url)) {
            sessionExpired = true;
            break;
          }
          if (res.status === 429) {
            this.jar.clear();
            throw new Error(RATE_LIMIT_ERROR_MESSAGE);
          }
          if (!res.ok) continue;
          const html = await res.text();
          if (isChaoxingLoginHtml(html)) {
            sessionExpired = true;
            break;
          }
          if (isChaoxingAntiSpiderResponse(res.url, html, res.status)) {
            this.jar.clear();
            throw new Error(RATE_LIMIT_ERROR_MESSAGE);
          }
          const courses = parseChaoxingCourseListHtml(html, res.url);
          if (courses.length > 0) {
            return courses;
          }
        } catch (err) {
          if (err instanceof Error && err.message === RATE_LIMIT_ERROR_MESSAGE) {
            throw err;
          }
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
  ): Promise<SingleCourseFetchResult> {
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

      if (isChaoxingLoginUrl(courseRes.url)) {
        return {
          items: [],
          error: '学习通登录态已过期',
          errorCode: 'expired',
          expired: true,
        };
      }
      if (courseRes.status === 429) {
        return {
          items: [],
          error: RATE_LIMIT_ERROR_MESSAGE,
          errorCode: 'rate_limited',
          rateLimited: true,
        };
      }
      if (!courseRes.ok) {
        return {
          items: [],
          error: `进入课程失败 (HTTP ${courseRes.status})`,
          errorCode: 'http_error',
        };
      }

      courseHtml = await courseRes.text();
      courseBaseUrl = courseRes.url || currentUrl;

      if (isChaoxingLoginHtml(courseHtml)) {
        return {
          items: [],
          error: '学习通登录态已过期',
          errorCode: 'expired',
          expired: true,
        };
      }
      if (isChaoxingAntiSpiderResponse(courseBaseUrl, courseHtml, courseRes.status)) {
        logUnexpectedChaoxingPage(
          'course-antispider',
          course.courseName,
          courseBaseUrl,
          courseRes.status,
          courseHtml
        );
        return {
          items: [],
          error: RATE_LIMIT_ERROR_MESSAGE,
          errorCode: 'rate_limited',
          rateLimited: true,
        };
      }

      const htmlRedirect = extractHtmlRedirectUrl(courseHtml, courseBaseUrl);
      if (htmlRedirect && htmlRedirect !== currentUrl) {
        if (isChaoxingLoginUrl(htmlRedirect)) {
          return {
            items: [],
            error: '学习通登录态已过期',
            errorCode: 'expired',
            expired: true,
          };
        }
        if (isChaoxingAntiSpiderResponse(htmlRedirect, '')) {
          return {
            items: [],
            error: RATE_LIMIT_ERROR_MESSAGE,
            errorCode: 'rate_limited',
            rateLimited: true,
          };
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
      return {
        items: [],
        error: '未找到作业列表入口（可能无作业模块）',
        errorCode: 'no_work_module',
      };
    }

    const hasSignedCandidate = candidates.some((u) => /[?&]enc=/i.test(u));
    let lastFailure = '作业列表页面无法识别';
    let lastErrorCode: ChaoxingCourseSyncErrorCode = 'invalid_page';

    for (const workListUrl of candidates) {
      try {
        let targetWorkUrl = workListUrl;
        for (let hop = 0; hop < 3; hop += 1) {
          const workRes = await this.fetchWithCookies(targetWorkUrl, {
            method: 'GET',
            headers: {
              Referer: courseBaseUrl,
            },
          });

          if (isChaoxingLoginUrl(workRes.url)) {
            return {
              items: [],
              error: '学习通登录态已过期',
              errorCode: 'expired',
              expired: true,
            };
          }
          if (workRes.status === 429) {
            return {
              items: [],
              error: RATE_LIMIT_ERROR_MESSAGE,
              errorCode: 'rate_limited',
              rateLimited: true,
            };
          }
          if (!workRes.ok) {
            lastFailure = `HTTP ${workRes.status}`;
            lastErrorCode = 'http_error';
            break;
          }

          const workHtml = await workRes.text();
          const workBaseUrl = workRes.url || targetWorkUrl;

          if (isValidChaoxingWorkListHtml(workHtml)) {
            const items = parseChaoxingWorkListHtml(
              workHtml,
              course.courseName,
              course.courseId,
              workBaseUrl
            );
            return { items, workListUrl: workBaseUrl };
          }

          if (isChaoxingLoginHtml(workHtml)) {
            return {
              items: [],
              error: '学习通登录态已过期',
              errorCode: 'expired',
              expired: true,
            };
          }
          if (isChaoxingAntiSpiderResponse(workBaseUrl, workHtml, workRes.status)) {
            logUnexpectedChaoxingPage(
              'work-antispider',
              course.courseName,
              workBaseUrl,
              workRes.status,
              workHtml
            );
            return {
              items: [],
              error: RATE_LIMIT_ERROR_MESSAGE,
              errorCode: 'rate_limited',
              rateLimited: true,
            };
          }

          const htmlRedirect = extractHtmlRedirectUrl(workHtml, workBaseUrl);
          if (htmlRedirect && htmlRedirect !== targetWorkUrl) {
            if (isChaoxingLoginUrl(htmlRedirect)) {
              return {
                items: [],
                error: '学习通登录态已过期',
                errorCode: 'expired',
                expired: true,
              };
            }
            if (isChaoxingAntiSpiderResponse(htmlRedirect, '')) {
              return {
                items: [],
                error: RATE_LIMIT_ERROR_MESSAGE,
                errorCode: 'rate_limited',
                rateLimited: true,
              };
            }
            targetWorkUrl = htmlRedirect;
            continue;
          }

          logUnexpectedChaoxingPage(
            'work-invalid',
            course.courseName,
            workBaseUrl,
            workRes.status,
            workHtml
          );
          const detail = describeChaoxingUnexpectedPage(workBaseUrl, workHtml);
          lastFailure =
            !hasSignedCandidate && detail === '返回页面非有效作业列表'
              ? '返回页面非有效作业列表（课程页未提取到 workEnc）'
              : detail;
          lastErrorCode = 'invalid_page';
          break;
        }
      } catch (err) {
        lastFailure = err instanceof Error ? err.message : '网络请求异常';
        lastErrorCode = 'network';
      }
    }

    return {
      items: [],
      error: `获取作业列表失败 (${lastFailure})`,
      errorCode: lastErrorCode,
    };
  }

  private async enrichUndatedTodoTask(
    item: ExternalTaskInput,
    referer: string
  ): Promise<{ stopProbing?: boolean }> {
    if (!item.url || !isSafeChaoxingUrl(item.url)) {
      return {};
    }

    let targetUrl = item.url;
    for (let hop = 0; hop < 3; hop += 1) {
      try {
        const res = await this.fetchWithCookies(targetUrl, {
          method: 'GET',
          headers: { Referer: referer },
        });
        if (isChaoxingLoginUrl(res.url)) {
          return { stopProbing: true };
        }
        if (res.status === 429) {
          return { stopProbing: true };
        }
        if (!res.ok) {
          return {};
        }

        const html = await res.text();
        const finalUrl = res.url || targetUrl;
        if (isChaoxingLoginHtml(html)) {
          return { stopProbing: true };
        }
        if (isChaoxingAntiSpiderResponse(finalUrl, html, res.status)) {
          return { stopProbing: true };
        }

        const detail = parseChaoxingWorkDetailHtml(html);
        if (detail.dueAt || detail.expired) {
          if (detail.dueAt) {
            item.dueAt = detail.dueAt;
            item.priority = computePriorityFromDueAt(detail.dueAt) ?? item.priority ?? 'low';
          }
          if (detail.expired) {
            item.expired = true;
          }
          return {};
        }

        // Only follow genuine short redirect stubs on detail pages
        if (html.length < 6000) {
          const redirect = extractHtmlRedirectUrl(html, finalUrl);
          if (redirect && redirect !== targetUrl && isSafeChaoxingUrl(redirect)) {
            if (isChaoxingLoginUrl(redirect) || isChaoxingAntiSpiderResponse(redirect, '')) {
              return { stopProbing: true };
            }
            targetUrl = redirect;
            continue;
          }
        }
        return {};
      } catch {
        return {};
      }
    }

    return {};
  }

  async syncCourses(
    courses: ChaoxingCourseSummary[],
    credentials: ChaoxingCredentials,
    onProgress?: (progress: ChaoxingDesktopSyncProgress) => void
  ): Promise<{
    items: ExternalTaskInput[];
    courseResults: ChaoxingCourseSyncItemResult[];
    abortedByRateLimit?: boolean;
    rateLimitMessage?: string;
  }> {
    onProgress?.({
      phase: 'logging_in',
      current: 0,
      total: courses.length,
      message: '正在校验学习通会话...',
    });

    const reusedExistingSession = this.jar.hasChaoxingAuthCookies();
    await this.ensureLoggedIn(credentials);

    let sessionRefreshedThisRun = !reusedExistingSession;
    let reloginAttempts = 0;
    let abortedByRateLimit = false;
    let rateLimitMessage: string | undefined;

    const allTasks: ExternalTaskInput[] = [];
    const itemRefererMap = new WeakMap<ExternalTaskInput, string>();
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
      const shouldRetryWithFreshLogin =
        (Boolean(result.expired) && reloginAttempts < 2) ||
        (result.errorCode === 'invalid_page' && !sessionRefreshedThisRun && reloginAttempts < 1);

      let abortAfterReloginFailure = false;
      if (shouldRetryWithFreshLogin) {
        reloginAttempts += 1;
        sessionRefreshedThisRun = true;
        onProgress?.({
          phase: 'logging_in',
          current: i + 1,
          total: courses.length,
          courseName: course.courseName,
          message: '检测到学习通会话异常，正在重新登录...',
        });
        const relogin = await this.login(credentials, { resetJar: true });
        if (!relogin.ok) {
          if (relogin.needsCaptcha) {
            result = {
              items: [],
              error: relogin.message,
              errorCode: 'rate_limited',
              rateLimited: true,
            };
          } else {
            result = {
              items: [],
              error: relogin.message,
              errorCode: 'expired',
            };
            abortAfterReloginFailure = true;
          }
        } else {
          result = await this.fetchSingleCourseWorksOnce(course);
        }
      }

      if (result.rateLimited) {
        this.jar.clear();
        abortedByRateLimit = true;
        rateLimitMessage = result.error ?? RATE_LIMIT_ERROR_MESSAGE;
        courseResults.push({
          courseKey: getChaoxingCourseKey(course),
          courseName: course.courseName,
          count: 0,
          error: rateLimitMessage,
          errorCode: 'rate_limited',
        });
        for (let j = i + 1; j < courses.length; j += 1) {
          const remaining = courses[j];
          courseResults.push({
            courseKey: getChaoxingCourseKey(remaining),
            courseName: remaining.courseName,
            count: 0,
            error: '已因学习通安全验证/频率限制中止后续课程拉取',
            errorCode: 'rate_limited',
          });
        }
        break;
      }

      const refererUrl = result.workListUrl ?? course.courseUrl;
      for (const taskItem of result.items) {
        itemRefererMap.set(taskItem, refererUrl);
      }
      allTasks.push(...result.items);
      courseResults.push({
        courseKey: getChaoxingCourseKey(course),
        courseName: course.courseName,
        count: result.items.length,
        error: result.error,
        ...(result.errorCode ? { errorCode: result.errorCode } : {}),
      });

      if (abortAfterReloginFailure) {
        for (let j = i + 1; j < courses.length; j += 1) {
          const remaining = courses[j];
          courseResults.push({
            courseKey: getChaoxingCourseKey(remaining),
            courseName: remaining.courseName,
            count: 0,
            error: result.error ?? '学习通重新登录失败',
            errorCode: 'expired',
          });
        }
        break;
      }

      if (i < courses.length - 1 && this.throttleMs > 0) {
        await this.delayFn(this.nextThrottleDelayMs());
      }
    }

    if (!abortedByRateLimit && this.maxDetailProbes > 0) {
      const undatedTodos = allTasks.filter(
        (item) =>
          item.status !== 'done' &&
          !item.expired &&
          item.dueAt === null &&
          typeof item.url === 'string' &&
          isSafeChaoxingUrl(item.url)
      );
      const probeList = undatedTodos.slice(0, this.maxDetailProbes);
      for (let k = 0; k < probeList.length; k += 1) {
        const item = probeList[k];
        onProgress?.({
          phase: 'fetching_works',
          current: courses.length,
          total: courses.length,
          courseName: item.courseName,
          message: `正在核验未定 DDL 作业 (${k + 1}/${probeList.length})：${item.title}`,
        });

        const probeRes = await this.enrichUndatedTodoTask(
          item,
          itemRefererMap.get(item) ?? 'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/list'
        );
        if (probeRes.stopProbing) {
          break;
        }
        if (k < probeList.length - 1 && this.throttleMs > 0) {
          await this.delayFn(Math.max(400, Math.floor(this.nextThrottleDelayMs() * 0.7)));
        }
      }
    }

    onProgress?.({
      phase: 'done',
      current: courses.length,
      total: courses.length,
      message: abortedByRateLimit
        ? '触发学习通安全验证/限流，已提前中止同步'
        : `已完成 ${courses.length} 门课程拉取`,
    });

    return {
      items: allTasks,
      courseResults,
      ...(abortedByRateLimit ? { abortedByRateLimit: true, rateLimitMessage } : {}),
    };
  }
}
