import {
  computePriorityFromDueAt,
  type BilibiliProgressPayload,
  type ChaoxingCourseSummary,
  type ExternalTaskInput,
} from '@workingtable/shared';
import {
  scanChaoxingFrameForCourses,
  scanChaoxingFrameForCurrentPageWorks,
} from '../adapters/chaoxing/domScanner.js';
import {
  describeChaoxingUnexpectedPage,
  extractChaoxingWorkListCandidates,
  extractHtmlRedirectUrl,
  isChaoxingAntiSpiderResponse,
  isChaoxingLoginHtml,
  isChaoxingLoginUrl,
  isSafeChaoxingUrl,
  isValidChaoxingWorkListHtml,
  parseChaoxingWorkDetailHtml,
  parseChaoxingWorkListHtml,
} from '../adapters/chaoxing/parser.js';
import {
  completeChaoxingAutoLogin,
  installChaoxingCookiePersistenceListeners,
  prepareChaoxingAutoLogin,
  recordChaoxingLogout,
  type ChaoxingAutoLoginCompleteInput,
  type ChaoxingAutoLoginPrepareInput,
} from './chaoxingAuth.js';
import {
  checkHealth,
  fetchBilibiliWhitelist,
  getSelectedChaoxingCourses,
  getStoredConfig,
  importBilibiliUrl,
  pushBilibiliProgress,
  pushTasks,
  saveSelectedChaoxingCourses,
  saveStoredConfig,
  sendPing,
  type ExtensionSyncConfig,
} from '../client/syncClient.js';

export type BackgroundMessage =
  | { type: 'GET_CONFIG' }
  | { type: 'SAVE_CONFIG'; config: ExtensionSyncConfig }
  | { type: 'CHECK_HEALTH' }
  | { type: 'SEND_PING'; message?: string }
  | { type: 'SCAN_ACTIVE_TAB' }
  | { type: 'SAVE_SELECTED_CHAOXING_COURSES'; keys: string[] }
  | { type: 'SYNC_CHAOXING_COURSES'; courses: ChaoxingCourseSummary[] }
  | { type: 'SYNC_CURRENT_CHAOXING_WORK_PAGE' }
  | {
      type: 'CHAOXING_WORK_PAGE_HTML';
      url: string;
      courseId: string;
      courseName: string;
      html: string;
    }
  | { type: 'GET_BILIBILI_WHITELIST' }
  | { type: 'REPORT_BILIBILI_PROGRESS'; payload: BilibiliProgressPayload }
  | { type: 'IMPORT_BILIBILI_URL'; url: string; preferCollection?: boolean }
  | { type: 'CHAOXING_RECORD_LOGOUT' }
  | ({ type: 'CHAOXING_AUTO_LOGIN_PREPARE' } & ChaoxingAutoLoginPrepareInput)
  | ({ type: 'CHAOXING_AUTO_LOGIN_COMPLETE' } & ChaoxingAutoLoginCompleteInput);

export interface ChaoxingCourseSyncResult {
  courseName: string;
  count: number;
  error?: string;
}

let cachedWhitelist: { bvids: string[]; fetchedAt: number } | null = null;

installChaoxingCookiePersistenceListeners();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] ?? null;
}

async function getCachedWhitelist(force = false): Promise<string[]> {
  const now = Date.now();
  if (!force && cachedWhitelist && now - cachedWhitelist.fetchedAt < 60_000) {
    return cachedWhitelist.bvids;
  }
  const config = await getStoredConfig();
  if (!config.token.trim()) return [];
  try {
    const res = await fetchBilibiliWhitelist(config);
    cachedWhitelist = { bvids: res.bvids, fetchedAt: now };
    return res.bvids;
  } catch {
    return cachedWhitelist?.bvids ?? [];
  }
}

function parseBilibiliFromUrl(rawUrl: string): { bvid: string; pageNumber: number } | null {
  try {
    const u = new URL(rawUrl);
    if (!/(^|\.)bilibili\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/);
    if (!m) return null;
    const pRaw = u.searchParams.get('p');
    const pNum = pRaw ? Number(pRaw) : 1;
    return {
      bvid: m[1],
      pageNumber: Number.isInteger(pNum) && pNum >= 1 ? pNum : 1,
    };
  } catch {
    return null;
  }
}

function isChaoxingUrl(rawUrl: string): boolean {
  try {
    return /(^|\.)chaoxing\.com$/i.test(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

async function scanChaoxingTab(tabId: number): Promise<{
  courses: ChaoxingCourseSummary[];
  hasWorkPage: boolean;
}> {
  const [courseFrames, workFrames] = await Promise.all([
    chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: scanChaoxingFrameForCourses,
    }),
    chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: scanChaoxingFrameForCurrentPageWorks,
    }),
  ]);

  const merged: ChaoxingCourseSummary[] = [];
  const seen = new Set<string>();
  for (const frameRes of courseFrames) {
    const list = frameRes.result;
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      const key = `${c.courseId}_${c.clazzId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(c);
    }
  }

  const hasWorkPage = workFrames.some((f) => Boolean(f.result));
  return { courses: merged, hasWorkPage };
}

const CHAOXING_RATE_LIMIT_MESSAGE =
  '触发学习通安全验证或访问过于频繁，请稍等几分钟并在页面完成验证后重试';

async function fetchChaoxingCourseWorks(
  course: ChaoxingCourseSummary
): Promise<{ items: ExternalTaskInput[]; error?: string; rateLimited?: boolean }> {
  try {
    let currentUrl = course.courseUrl;
    let courseHtml = '';
    let courseBaseUrl = currentUrl;

    // Follow HTTP redirects and up to 2 HTML/JS/meta redirect hops
    for (let hop = 0; hop < 3; hop += 1) {
      const courseRes = await fetch(currentUrl, {
        method: 'GET',
        credentials: 'include',
        redirect: 'follow',
      });

      if (isChaoxingLoginUrl(courseRes.url)) {
        return { items: [], error: '学习通登录态已过期，请先在页面刷新登录' };
      }
      if (courseRes.status === 429) {
        return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
      }
      if (!courseRes.ok) {
        return { items: [], error: `进入课程失败 (HTTP ${courseRes.status})` };
      }

      courseHtml = await courseRes.text();
      courseBaseUrl = courseRes.url || currentUrl;

      if (isChaoxingLoginHtml(courseHtml)) {
        return { items: [], error: '学习通登录态已过期，请先在页面刷新登录' };
      }
      if (isChaoxingAntiSpiderResponse(courseBaseUrl, courseHtml, courseRes.status)) {
        return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
      }

      const htmlRedirect = extractHtmlRedirectUrl(courseHtml, courseBaseUrl);
      if (htmlRedirect && htmlRedirect !== currentUrl) {
        if (isChaoxingLoginUrl(htmlRedirect)) {
          return { items: [], error: '学习通登录态已过期，请先在页面刷新登录' };
        }
        if (isChaoxingAntiSpiderResponse(htmlRedirect, '')) {
          return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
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

    const hasSignedCandidate = candidates.some((u) => /[?&]enc=/i.test(u));
    let lastFailure = '作业列表页面无法识别';
    for (const workListUrl of candidates) {
      try {
        let targetWorkUrl = workListUrl;
        for (let hop = 0; hop < 3; hop += 1) {
          const workRes = await fetch(targetWorkUrl, {
            method: 'GET',
            credentials: 'include',
            redirect: 'follow',
          });

          if (isChaoxingLoginUrl(workRes.url)) {
            return { items: [], error: '学习通登录态已过期，请先刷新页面' };
          }
          if (workRes.status === 429) {
            return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
          }
          if (!workRes.ok) {
            lastFailure = `HTTP ${workRes.status}`;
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
            return { items };
          }

          if (isChaoxingLoginHtml(workHtml)) {
            return { items: [], error: '学习通登录态已过期，请先刷新页面' };
          }
          if (isChaoxingAntiSpiderResponse(workBaseUrl, workHtml, workRes.status)) {
            return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
          }

          const htmlRedirect = extractHtmlRedirectUrl(workHtml, workBaseUrl);
          if (htmlRedirect && htmlRedirect !== targetWorkUrl) {
            if (isChaoxingLoginUrl(htmlRedirect)) {
              return { items: [], error: '学习通登录态已过期，请先刷新页面' };
            }
            if (isChaoxingAntiSpiderResponse(htmlRedirect, '')) {
              return { items: [], error: CHAOXING_RATE_LIMIT_MESSAGE, rateLimited: true };
            }
            targetWorkUrl = htmlRedirect;
            continue;
          }

          const detail = describeChaoxingUnexpectedPage(workBaseUrl, workHtml);
          lastFailure =
            !hasSignedCandidate && detail === '返回页面非有效作业列表'
              ? '返回页面非有效作业列表（课程页未提取到 workEnc）'
              : detail;
          break;
        }
      } catch (err) {
        lastFailure = err instanceof Error ? err.message : '网络请求异常';
      }
    }

    return { items: [], error: `获取作业列表失败 (${lastFailure})` };
  } catch (err) {
    return {
      items: [],
      error: err instanceof Error ? err.message : '拉取异常',
    };
  }
}

async function enrichUndatedChaoxingTodoTask(
  item: ExternalTaskInput
): Promise<{ stopProbing?: boolean }> {
  if (!item.url || !isSafeChaoxingUrl(item.url)) {
    return {};
  }
  let targetUrl = item.url;
  for (let hop = 0; hop < 3; hop += 1) {
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        credentials: 'include',
        redirect: 'follow',
      });
      if (isChaoxingLoginUrl(res.url) || res.status === 429) {
        return { stopProbing: true };
      }
      if (!res.ok) return {};
      const html = await res.text();
      const finalUrl = res.url || targetUrl;
      if (isChaoxingLoginHtml(html) || isChaoxingAntiSpiderResponse(finalUrl, html, res.status)) {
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

chrome.runtime.onMessage.addListener((msg: BackgroundMessage, _sender, sendResponse) => {
  void (async () => {
    switch (msg.type) {
      case 'GET_CONFIG': {
        const config = await getStoredConfig();
        sendResponse({ ok: true, config });
        break;
      }

      case 'SAVE_CONFIG': {
        const config = await saveStoredConfig(msg.config);
        cachedWhitelist = null;
        sendResponse({ ok: true, config });
        break;
      }

      case 'CHECK_HEALTH': {
        const config = await getStoredConfig();
        const health = await checkHealth(config);
        sendResponse({ ok: true, health });
        break;
      }

      case 'SEND_PING': {
        const config = await getStoredConfig();
        const result = await sendPing(config, msg.message);
        sendResponse(result);
        break;
      }

      case 'SCAN_ACTIVE_TAB': {
        const tab = await getActiveTab();
        const url = tab?.url ?? '';
        if (tab?.id && isChaoxingUrl(url)) {
          try {
            const [{ courses, hasWorkPage }, selectedKeys] = await Promise.all([
              scanChaoxingTab(tab.id),
              getSelectedChaoxingCourses(),
            ]);
            sendResponse({
              ok: true,
              site: 'chaoxing',
              url,
              courses,
              hasWorkPage,
              selectedKeys,
            });
          } catch (err) {
            sendResponse({
              ok: false,
              site: 'chaoxing',
              url,
              message: err instanceof Error ? err.message : '扫描页面失败',
            });
          }
          break;
        }

        const bili = parseBilibiliFromUrl(url);
        if (bili) {
          const bvids = await getCachedWhitelist();
          sendResponse({
            ok: true,
            site: 'bilibili',
            url,
            bvid: bili.bvid,
            pageNumber: bili.pageNumber,
            inWhitelist: bvids.includes(bili.bvid),
          });
          break;
        }

        sendResponse({ ok: true, site: 'other', url });
        break;
      }

      case 'SAVE_SELECTED_CHAOXING_COURSES': {
        await saveSelectedChaoxingCourses(msg.keys);
        sendResponse({ ok: true });
        break;
      }

      case 'SYNC_CHAOXING_COURSES': {
        const config = await getStoredConfig();
        if (!config.token.trim()) {
          sendResponse({ ok: false, message: '请先配置并保存桌面端鉴权 Token' });
          break;
        }
        const courses = msg.courses;
        await saveSelectedChaoxingCourses(
          courses.map((c) => `${c.courseId}_${c.clazzId}`)
        );

        const allTasks: ExternalTaskInput[] = [];
        const courseResults: ChaoxingCourseSyncResult[] = [];

        let abortedByRateLimit = false;
        for (let i = 0; i < courses.length; i += 1) {
          const course = courses[i];
          void chrome.runtime
            .sendMessage({
              type: 'CHAOXING_SYNC_PROGRESS',
              current: i + 1,
              total: courses.length,
              courseName: course.courseName,
            })
            .catch(() => {});

          const res = await fetchChaoxingCourseWorks(course);
          allTasks.push(...res.items);
          courseResults.push({
            courseName: course.courseName,
            count: res.items.length,
            error: res.error,
          });

          if (res.rateLimited) {
            abortedByRateLimit = true;
            for (let j = i + 1; j < courses.length; j += 1) {
              courseResults.push({
                courseName: courses[j].courseName,
                count: 0,
                error: '已因学习通安全验证/频率限制中止后续课程拉取',
              });
            }
            break;
          }

          if (i < courses.length - 1) {
            await sleep(800 + Math.floor(Math.random() * 400));
          }
        }

        if (!abortedByRateLimit) {
          const undatedTodos = allTasks
            .filter(
              (item) =>
                item.status !== 'done' &&
                !item.expired &&
                item.dueAt === null &&
                typeof item.url === 'string' &&
                isSafeChaoxingUrl(item.url)
            )
            .slice(0, 6);
          for (let k = 0; k < undatedTodos.length; k += 1) {
            const probeRes = await enrichUndatedChaoxingTodoTask(undatedTodos[k]);
            if (probeRes.stopProbing) break;
            if (k < undatedTodos.length - 1) {
              await sleep(600 + Math.floor(Math.random() * 300));
            }
          }
        }

        try {
          if (allTasks.length > 0) {
            const pushed = await pushTasks(config, {
              source: 'chaoxing',
              items: allTasks,
            });
            sendResponse({
              ok: true,
              totalFetched: allTasks.length,
              inserted: pushed.inserted,
              updated: pushed.updated,
              courseResults,
            });
          } else {
            sendResponse({
              ok: true,
              totalFetched: 0,
              inserted: 0,
              updated: 0,
              courseResults,
            });
          }
        } catch (err) {
          sendResponse({
            ok: false,
            message:
              err instanceof Error
                ? `推送到桌面端失败：${err.message}`
                : '推送到桌面端失败，请确认桌面端本地同步服务已开启',
          });
        }
        break;
      }

      case 'SYNC_CURRENT_CHAOXING_WORK_PAGE': {
        const tab = await getActiveTab();
        const config = await getStoredConfig();
        if (!tab?.id) {
          sendResponse({ ok: false, message: '未找到当前标签页' });
          break;
        }
        const frames = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: scanChaoxingFrameForCurrentPageWorks,
        });
        const items: ExternalTaskInput[] = [];
        for (const f of frames) {
          if (!f.result) continue;
          const parsed = parseChaoxingWorkListHtml(
            f.result.html,
            f.result.courseName,
            f.result.courseId,
            f.result.url
          );
          items.push(...parsed);
        }
        if (items.length === 0) {
          sendResponse({ ok: true, totalFetched: 0, inserted: 0, updated: 0 });
          break;
        }
        try {
          const pushed = await pushTasks(config, { source: 'chaoxing', items });
          sendResponse({
            ok: true,
            totalFetched: items.length,
            inserted: pushed.inserted,
            updated: pushed.updated,
          });
        } catch (err) {
          sendResponse({
            ok: false,
            message: err instanceof Error ? err.message : '推送失败',
          });
        }
        break;
      }

      case 'CHAOXING_WORK_PAGE_HTML': {
        const config = await getStoredConfig();
        if (!config.token.trim()) {
          sendResponse({ ok: false });
          break;
        }
        const items = parseChaoxingWorkListHtml(
          msg.html,
          msg.courseName,
          msg.courseId,
          msg.url
        );
        if (items.length === 0) {
          sendResponse({ ok: true, pushed: 0 });
          break;
        }
        try {
          await pushTasks(config, { source: 'chaoxing', items });
          sendResponse({ ok: true, pushed: items.length });
        } catch {
          sendResponse({ ok: false });
        }
        break;
      }

      case 'GET_BILIBILI_WHITELIST': {
        const bvids = await getCachedWhitelist();
        sendResponse({ ok: true, bvids });
        break;
      }

      case 'REPORT_BILIBILI_PROGRESS': {
        const config = await getStoredConfig();
        if (!config.token.trim()) {
          sendResponse({ ok: false });
          break;
        }
        try {
          const result = await pushBilibiliProgress(config, msg.payload);
          sendResponse(result);
        } catch {
          sendResponse({ ok: false });
        }
        break;
      }

      case 'CHAOXING_RECORD_LOGOUT': {
        await recordChaoxingLogout();
        sendResponse({ ok: true });
        break;
      }

      case 'CHAOXING_AUTO_LOGIN_PREPARE': {
        const result = await prepareChaoxingAutoLogin({
          transferKey: msg.transferKey,
          currentUrl: msg.currentUrl,
          referUrl: msg.referUrl,
          fromLogoutReferrer: msg.fromLogoutReferrer,
          force: msg.force,
        });
        sendResponse(result);
        break;
      }

      case 'CHAOXING_AUTO_LOGIN_COMPLETE': {
        const result = await completeChaoxingAutoLogin({
          success: msg.success,
          credentialVersion: msg.credentialVersion,
          targetUrl: msg.targetUrl,
          reason: msg.reason,
          needsCaptcha: msg.needsCaptcha,
        });
        sendResponse({ ok: true, ...result });
        break;
      }

      case 'IMPORT_BILIBILI_URL': {
        const config = await getStoredConfig();
        if (!config.token.trim()) {
          sendResponse({ ok: false, message: '请先填入桌面端鉴权 Token' });
          break;
        }
        try {
          const res = await importBilibiliUrl(
            config,
            msg.url,
            msg.preferCollection ?? true
          );
          cachedWhitelist = null;
          const tab = await getActiveTab();
          if (tab?.id) {
            void chrome.tabs.sendMessage(tab.id, { type: 'WHITELIST_UPDATED' }).catch(() => {});
          }
          sendResponse({ ok: true, course: res.course });
        } catch (err) {
          sendResponse({
            ok: false,
            message: err instanceof Error ? err.message : '加入网课失败',
          });
        }
        break;
      }
    }
  })();

  return true;
});
