import { computePriorityFromDueAt } from './format.js';
import type { ChaoxingCourseSummary } from '../types/sync.js';
import type { ExternalTaskInput, TaskStatus } from '../types/task.js';

export const CHAOXING_DEFAULT_TRANSFER_KEY = 'u2oh6Vu^HWe4_AES';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MIN_MS = 60 * 1000;

export function getChaoxingCourseKey(
  course: Pick<ChaoxingCourseSummary, 'courseId' | 'clazzId'>
): string {
  return `${course.courseId}_${course.clazzId}`;
}

export function isSafeChaoxingUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return /(^|\.)chaoxing\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

export function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAbsoluteUrl(rawUrl: string, baseUrl: string): string {
  const cleaned = decodeHtmlEntities(rawUrl).trim();
  try {
    return new URL(cleaned, baseUrl).toString();
  } catch {
    return cleaned;
  }
}

function resolveShortMonthDayDate(
  month: number,
  day: number,
  hour: number,
  minute: number,
  nowMs: number
): Date {
  const nowDate = new Date(nowMs);
  const year = nowDate.getFullYear();
  const candidate = new Date(year, month - 1, day, hour, minute, 0);
  const halfYearMs = 183 * DAY_MS;
  const diff = candidate.getTime() - nowMs;
  if (diff < -halfYearMs) {
    return new Date(year + 1, month - 1, day, hour, minute, 0);
  }
  if (diff > halfYearMs) {
    return new Date(year - 1, month - 1, day, hour, minute, 0);
  }
  return candidate;
}

function parseSingleChaoxingDateText(text: string, nowMs: number): string | null {
  // 2. Full date-time: YYYY-MM-DD HH:mm(:ss) or YYYY/MM/DD HH:mm or YYYY年MM月DD日 HH:mm
  const fullMatch = text.match(
    /(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})日?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/
  );
  if (fullMatch) {
    const year = Number(fullMatch[1]);
    const month = Number(fullMatch[2]) - 1;
    const day = Number(fullMatch[3]);
    const hour = Number(fullMatch[4]);
    const minute = Number(fullMatch[5]);
    const second = Number(fullMatch[6] ?? 0);
    const dt = new Date(year, month, day, hour, minute, second);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString();
    }
  }

  // 3. Date only: YYYY-MM-DD
  const dateOnlyMatch = text.match(/(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})日?/);
  if (dateOnlyMatch) {
    const dt = new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3]),
      23,
      59,
      0
    );
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString();
    }
  }

  // 4. Short date-time: MM-DD HH:mm (with nearest-year resolution across year boundaries)
  const shortMatch = text.match(/(\d{1,2})\s*[-/月]\s*(\d{1,2})日?\s*(\d{1,2}):(\d{2})/);
  if (shortMatch) {
    const dt = resolveShortMonthDayDate(
      Number(shortMatch[1]),
      Number(shortMatch[2]),
      Number(shortMatch[3]),
      Number(shortMatch[4]),
      nowMs
    );
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString();
    }
  }

  return null;
}

export function parseChaoxingDeadlineText(
  rawText: string,
  nowMs = Date.now()
): string | null {
  const text = stripHtmlTags(rawText);
  if (!text) return null;

  if (/(?:无截止|不限时|永久有效|暂无截止|未设置截止)/.test(text)) {
    return null;
  }

  // 1. Relative countdown: e.g. "剩余 2天4小时30分钟" or "剩余 5小时"
  if (text.includes('剩余') || text.includes('还有')) {
    const relMatch = text.match(
      /(?:剩余|还有)\s*(?:(\d+)\s*天)?\s*(?:(\d+)\s*(?:小时|时))?\s*(?:(\d+)\s*(?:分钟|分))?/
    );
    if (relMatch && (relMatch[1] || relMatch[2] || relMatch[3])) {
      const days = Number(relMatch[1] ?? 0);
      const hours = Number(relMatch[2] ?? 0);
      const mins = Number(relMatch[3] ?? 0);
      const deltaMs = days * DAY_MS + hours * HOUR_MS + mins * MIN_MS;
      return new Date(nowMs + deltaMs).toISOString();
    }
  }

  // 1.5 Date range: e.g. "作答时间: 11-02 08:00 至 11-16 08:00" -> prefer the END date-time
  const rangeMatch = text.match(
    /(?:(?:\d{4}\s*[-/年]\s*)?\d{1,2}\s*[-/月]\s*\d{1,2}日?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?)\s*(?:至|到|~|～|—|–|\s-\s)\s*((?:\d{4}\s*[-/年]\s*)?\d{1,2}\s*[-/月]\s*\d{1,2}日?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?)/
  );
  if (rangeMatch?.[1]) {
    const parsedEnd = parseSingleChaoxingDateText(rangeMatch[1], nowMs);
    if (parsedEnd) {
      return parsedEnd;
    }
  }

  return parseSingleChaoxingDateText(text, nowMs);
}

function extractInputValue(html: string, key: string): string | null {
  const inputRegex = /<input\b([^>]+)>/gi;
  let match: RegExpExecArray | null;
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idOrNameRegex = new RegExp(`\\b(?:id|name)=["']${escapedKey}["']`, 'i');

  while ((match = inputRegex.exec(html)) !== null) {
    const attrs = match[1];
    if (!idOrNameRegex.test(attrs)) continue;
    const valMatch = attrs.match(/\bvalue=["']([^"']*)["']/i);
    if (valMatch && valMatch[1]) {
      return decodeHtmlEntities(valMatch[1]).trim();
    }
  }
  return null;
}

function extractAttrValue(attrs: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = attrs.match(new RegExp(`\\b${escaped}=["']([^"']*)["']`, 'i'));
    if (m?.[1]?.trim()) {
      return decodeHtmlEntities(m[1]).trim();
    }
  }
  return '';
}

function parseCourseQueryParams(rawUrl: string, baseUrl: string): {
  url: string;
  courseId: string;
  clazzId: string;
  cpi: string;
} | null {
  try {
    const u = new URL(decodeHtmlEntities(rawUrl).trim(), baseUrl);
    return {
      url: u.toString(),
      courseId: u.searchParams.get('courseId') ?? u.searchParams.get('courseid') ?? '',
      clazzId:
        u.searchParams.get('clazzid') ??
        u.searchParams.get('clazzId') ??
        u.searchParams.get('classId') ??
        '',
      cpi: u.searchParams.get('cpi') ?? '',
    };
  } catch {
    return null;
  }
}

export function extractChaoxingTransferKey(html: string): string | null {
  if (!html) return null;
  const patterns = [
    /transferKey\s*[:=]\s*["']([^"']{8,64})["']/i,
    /encryptByAES\([^,]+,\s*["']([^"']{8,64})["']\)/i,
    /<input\b[^>]*\b(?:id|name)=["']transferKey["'][^>]*\bvalue=["']([^"']{8,64})["']/i,
  ];
  for (const pattern of patterns) {
    const m = html.match(pattern);
    if (m?.[1]?.trim()) {
      return m[1].trim();
    }
  }
  return null;
}

export function parseChaoxingCourseListHtml(
  html: string,
  baseUrl = 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/courselistdata'
): ChaoxingCourseSummary[] {
  const results: ChaoxingCourseSummary[] = [];
  const seen = new Set<string>();

  if (!html || html.trim().length < 20) {
    return results;
  }

  const normalized = decodeHtmlEntities(html);

  // Strategy A: Match <li ... class="...course..." ...>...</li> or <li ... courseid="...">...</li>
  const liRegex = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;

  while ((match = liRegex.exec(normalized)) !== null) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';

    const looksLikeCourseCard =
      /\bclass=["'][^"']*\bcourse\b[^"']*["']/i.test(attrs) ||
      /\b(?:courseid|data-courseid|clazzid|data-clazzid)=/i.test(attrs) ||
      /course-name|stucoursemiddle|mycourse\/stu|studentcourse/i.test(inner);

    if (!looksLikeCourseCard) continue;

    // Prefer direct course jump link
    const linkMatches = Array.from(inner.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi));
    let chosenLinkAttrs = '';
    let chosenLinkText = '';
    let parsedLink: ReturnType<typeof parseCourseQueryParams> = null;

    for (const lm of linkMatches) {
      const aAttrs = lm[1] ?? '';
      const href = extractAttrValue(aAttrs, ['href']);
      if (!href || href.startsWith('javascript:') || href === '#') continue;
      if (/(?:stucoursemiddle|mycourse\/stu|studentcourse|courseId=|courseid=)/i.test(href)) {
        chosenLinkAttrs = aAttrs;
        chosenLinkText = stripHtmlTags(lm[2] ?? '');
        parsedLink = parseCourseQueryParams(href, baseUrl);
        if (/(?:stucoursemiddle|mycourse\/stu|studentcourse)/i.test(href)) {
          break;
        }
      }
    }

    const courseId =
      extractAttrValue(attrs, ['courseid', 'data-courseid', 'courseId']) ||
      extractInputValue(inner, 'courseId') ||
      extractInputValue(inner, 'courseid') ||
      parsedLink?.courseId ||
      '';

    if (!courseId) continue;

    const clazzId =
      extractAttrValue(attrs, ['clazzid', 'data-clazzid', 'clazzId', 'classId']) ||
      extractInputValue(inner, 'clazzId') ||
      extractInputValue(inner, 'clazzid') ||
      extractInputValue(inner, 'classId') ||
      parsedLink?.clazzId ||
      '';

    const cpi =
      extractAttrValue(attrs, ['cpi', 'data-cpi']) ||
      extractInputValue(inner, 'cpi') ||
      parsedLink?.cpi ||
      '';

    const nameBlockMatch =
      inner.match(
        /<(span|p|div|a|h[1-6])\b([^>]*\bclass=["'][^"']*course-name[^"']*["'][^>]*)>([\s\S]*?)<\/\1>/i
      ) ??
      inner.match(/<h3\b([^>]*)>([\s\S]*?)<\/h3>/i);

    let courseName = '';
    if (nameBlockMatch) {
      const blockAttrs = nameBlockMatch.length >= 4 ? nameBlockMatch[2] : nameBlockMatch[1];
      const blockBody = nameBlockMatch.length >= 4 ? nameBlockMatch[3] : nameBlockMatch[2];
      courseName = extractAttrValue(blockAttrs, ['title']) || stripHtmlTags(blockBody);
    }
    if (!courseName) {
      courseName = extractAttrValue(chosenLinkAttrs, ['title']) || chosenLinkText;
    }
    courseName = courseName.replace(/\s+/g, ' ').trim();
    if (!courseName) continue;

    // Extract metadata lines (teacher, open time)
    const teacherMatch = inner.match(
      /<(p|span|div)\b[^>]*\bclass=["'][^"']*(?:line2|color3)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
    );
    const openTimeMatch =
      inner.match(/开课时间[：:\s]*([^<\n]{4,40})/i) ??
      inner.match(/<(p|span|div)\b[^>]*>([\s\S]*?开课时间[\s\S]*?)<\/\1>/i);

    const openTime = openTimeMatch
      ? stripHtmlTags(openTimeMatch[0]).replace(/\s+/g, ' ').trim()
      : '';

    let teacherName = teacherMatch ? stripHtmlTags(teacherMatch[2]) : '';
    if (teacherName.includes('开课时间')) {
      teacherName = '';
    }

    const courseUrl =
      parsedLink?.url ||
      `https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=${encodeURIComponent(
        courseId
      )}&clazzid=${encodeURIComponent(clazzId)}&cpi=${encodeURIComponent(cpi)}`;

    const key = `${courseId}_${clazzId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    results.push({
      courseId,
      clazzId,
      cpi,
      courseName,
      teacherName,
      openTime,
      courseUrl,
    });
  }

  // Strategy B: Fallback anchor scan if no card matched
  if (results.length === 0) {
    const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let aMatch: RegExpExecArray | null;
    while ((aMatch = anchorRegex.exec(normalized)) !== null) {
      const attrs = aMatch[1] ?? '';
      const href = extractAttrValue(attrs, ['href']);
      if (!href || !/(?:courseId=|courseid=)/i.test(href)) continue;
      const parsed = parseCourseQueryParams(href, baseUrl);
      if (!parsed || !parsed.courseId) continue;
      const courseName = (extractAttrValue(attrs, ['title']) || stripHtmlTags(aMatch[2] ?? ''))
        .replace(/\s+/g, ' ')
        .trim();
      if (!courseName || courseName.length < 2) continue;

      const key = `${parsed.courseId}_${parsed.clazzId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({
        courseId: parsed.courseId,
        clazzId: parsed.clazzId,
        cpi: parsed.cpi,
        courseName,
        teacherName: '',
        openTime: '',
        courseUrl: parsed.url,
      });
    }
  }

  return results;
}

export function extractHtmlRedirectUrl(html: string, baseUrl: string): string | null {
  const normalized = decodeHtmlEntities(html);

  const metaMatch = normalized.match(
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)["']/i
  );
  if (metaMatch?.[1]) {
    return resolveAbsoluteUrl(metaMatch[1], baseUrl);
  }

  const jsPatterns = [
    /(?:window|top|self)?\.?location\.href\s*=\s*["']([^"']+)["']/i,
    /(?:window|top|self)?\.?location\.replace\(\s*["']([^"']+)["']\s*\)/i,
  ];
  const hasCourseWorkMarkers =
    /\bdataname=["']zy["']/i.test(normalized) ||
    /\b(?:id|name)=["']workEnc["']/i.test(normalized) ||
    /\/mooc2(?:-ans)?\/work\/list/i.test(normalized);

  for (const pattern of jsPatterns) {
    const m = normalized.match(pattern);
    const target = m?.[1]?.trim();
    if (!target || target.startsWith('javascript:') || target.startsWith('#')) {
      continue;
    }
    if (html.length >= 6000 && hasCourseWorkMarkers) {
      continue;
    }
    const isStubOrCourseRedirect =
      html.length < 6000 ||
      /(?:mycourse\/stu|mycourse\/studentcourse|stucoursemiddle|passport2\.chaoxing\.com)/i.test(
        target
      );
    if (isStubOrCourseRedirect) {
      return resolveAbsoluteUrl(target, baseUrl);
    }
  }

  return null;
}

export function extractChaoxingWorkListCandidates(
  courseHtml: string,
  baseUrl: string,
  courseMeta: { courseId: string; clazzId: string; cpi: string }
): string[] {
  const normalizedHtml = decodeHtmlEntities(courseHtml);
  const candidates: string[] = [];
  const addCandidate = (raw: string | null | undefined) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('javascript:') || trimmed === '#') return;
    const resolved = resolveAbsoluteUrl(trimmed, baseUrl);
    if (!candidates.includes(resolved)) {
      candidates.push(resolved);
    }
  };

  // Strategy 1: direct work list URLs or <li dataname="zy"> in course navigation HTML
  const directPatterns = [
    /["']((?:https?:\/\/[^"']*)?\/mooc2(?:-ans)?\/work\/list[^"']*)["']/i,
    /["']((?:https?:\/\/[^"']*)?\/mooc-ans\/mooc2\/work\/list[^"']*)["']/i,
    /["']((?:https?:\/\/[^"']*)?\/work\/getAllWork[^"']*)["']/i,
    /["']((?:https?:\/\/[^"']*)?\/mooc-ans\/work\/getAllWork[^"']*)["']/i,
  ];

  for (const pattern of directPatterns) {
    const m = normalizedHtml.match(pattern);
    if (m?.[1]) {
      addCandidate(m[1]);
    }
  }

  const zyMatch = normalizedHtml.match(
    /<li\b[^>]*\bdataname=["']zy["'][^>]*>([\s\S]*?)<\/li>/i
  );
  if (zyMatch) {
    const block = zyMatch[0];
    const urlAttr = block.match(/\b(?:data-url|data|href)=["']([^"']+)["']/i);
    if (urlAttr?.[1]) {
      addCandidate(urlAttr[1]);
    }
  }

  // Strategy 2: extract courseId / clazzId / cpi / workEnc regardless of attribute order
  const cid =
    extractInputValue(normalizedHtml, 'courseId') ||
    extractInputValue(normalizedHtml, 'courseid') ||
    courseMeta.courseId;
  const clazzId =
    extractInputValue(normalizedHtml, 'clazzId') ||
    extractInputValue(normalizedHtml, 'clazzid') ||
    extractInputValue(normalizedHtml, 'classId') ||
    courseMeta.clazzId;
  const cpi = extractInputValue(normalizedHtml, 'cpi') || courseMeta.cpi;

  const workEnc =
    extractInputValue(normalizedHtml, 'workEnc') ||
    normalizedHtml.match(/workEnc\s*[:=]\s*["']([0-9a-zA-Z]+)["']/i)?.[1] ||
    extractInputValue(normalizedHtml, 'enc') ||
    '';

  const baseOrigin = (() => {
    try {
      const origin = new URL(baseUrl).origin;
      // mooc2-ans portal pages route API/list requests through mooc1.chaoxing.com
      if (origin.includes('mooc2-ans.chaoxing.com')) {
        return 'https://mooc1.chaoxing.com';
      }
      return origin;
    } catch {
      return 'https://mooc1.chaoxing.com';
    }
  })();

  if (cid && workEnc) {
    const mooc2Params = new URLSearchParams({
      courseId: cid,
      classId: clazzId || '',
      cpi: cpi || '',
      ut: 's',
      enc: workEnc,
    });
    addCandidate(`${baseOrigin}/mooc2/work/list?${mooc2Params.toString()}`);
    if (baseOrigin !== 'https://mooc1.chaoxing.com') {
      addCandidate(`https://mooc1.chaoxing.com/mooc2/work/list?${mooc2Params.toString()}`);
    }
    addCandidate(`https://mooc1.chaoxing.com/mooc-ans/mooc2/work/list?${mooc2Params.toString()}`);

    const legacyParams = new URLSearchParams({
      courseId: cid,
      classId: clazzId || '',
      isdisplaytable: '2',
      mooc: '1',
      ut: 's',
      enc: workEnc,
      cpi: cpi || '',
    });
    addCandidate(`https://mooc1.chaoxing.com/work/getAllWork?${legacyParams.toString()}`);
  }

  // Strategy 3: last-resort fallback without enc
  if (cid && clazzId) {
    const plainParams = new URLSearchParams({
      courseId: cid,
      classId: clazzId,
      cpi: cpi || '',
      ut: 's',
    });
    addCandidate(`https://mooc1.chaoxing.com/mooc2/work/list?${plainParams.toString()}`);
  }

  return candidates;
}

export function extractChaoxingWorkListUrl(
  courseHtml: string,
  baseUrl: string,
  courseMeta: { courseId: string; clazzId: string; cpi: string }
): string | null {
  return extractChaoxingWorkListCandidates(courseHtml, baseUrl, courseMeta)[0] ?? null;
}

export function isChaoxingLoginUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /passport2\.chaoxing\.com\/(?:(?:v\d+\/)?(?:login|newlogin|mlogin|wlogin)|(?:\?|$))/i.test(
    rawUrl
  );
}

export function isChaoxingLoginHtml(html: string): boolean {
  if (!html) return false;
  if (
    /<title>\s*(?:用户登录|登录|超星登录)\s*<\/title>/i.test(html) ||
    /passport2\.chaoxing\.com\/fanyalogin/i.test(html) ||
    /<form\b[^>]*\baction=["'][^"']*fanyalogin/i.test(html) ||
    (/\bid=["']unameId["']/i.test(html) && /\bid=["']pwdId["']/i.test(html))
  ) {
    return true;
  }
  if (
    html.length < 4000 &&
    /passport2\.chaoxing\.com\/(?:(?:v\d+\/)?(?:login|newlogin|mlogin|wlogin))/i.test(html)
  ) {
    return true;
  }
  return false;
}

export function isValidChaoxingWorkListHtml(html: string): boolean {
  if (!html || html.trim().length < 20) return false;
  if (
    /(?:passport2\.chaoxing\.com|<title>\s*用户登录\s*<\/title>|404 Not Found|参数错误|非法请求|很抱歉，您访问的页面不存在|antispiderShowVerify)/i.test(
      html
    )
  ) {
    return false;
  }
  return /(?:bottomList|ulDiv|workId|workAnswerId|dowork|暂无作业|没有作业|作业列表|myWork)/i.test(
    html
  );
}

export function isChaoxingAntiSpiderResponse(
  rawUrl: string,
  html: string,
  status?: number
): boolean {
  if (status === 429) return true;
  if (
    rawUrl &&
    /(?:antispiderShowVerify|antispider|processVerify|verifyCode|securityVerify|captcha)/i.test(
      rawUrl
    )
  ) {
    return true;
  }
  if (!html) return false;
  if (isValidChaoxingWorkListHtml(html)) return false;

  if (
    /(?:antispiderShowVerify|antispider|processVerify|captcha-box|cx_captcha|tc-captcha)/i.test(
      html
    )
  ) {
    return true;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
  if (/^(?:安全验证|验证|验证码|访问受限|操作过于频繁|系统安全验证)$/.test(titleText)) {
    return true;
  }

  const plainText = stripHtmlTags(html);
  if (
    /(?:您的访问过于频繁|访问过于频繁|请求过于频繁|操作过于频繁|访问频率过高|请完成安全验证|请先完成安全验证|拖动下方滑块|人机验证|安全验证后继续)/.test(
      plainText
    )
  ) {
    return true;
  }

  return false;
}

export function describeChaoxingUnexpectedPage(rawUrl: string, html: string): string {
  const plainText = html ? stripHtmlTags(html) : '';
  const titleMatch = html ? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) : null;
  const titleText = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 36) : '';

  const knownHintPatterns: Array<[RegExp, string]> = [
    [/参数错误|参数异常|签名验证失败|校验失败|非法请求/, '参数校验失败或页面入口已变更'],
    [/没有权限|暂无权限|无权访问|不属于该课程|未加入该课程/, '当前账号无访问权限'],
    [/课程已关闭|课程已结束|课程不存在|该课程已删除/, '课程已关闭或不存在'],
    [/系统繁忙|服务暂不可用|请稍后再试/, '学习通服务繁忙'],
    [/404 Not Found|很抱歉，您访问的页面不存在|页面不存在/, '页面不存在 (404)'],
    [/502 Bad Gateway|503 Service|504 Gateway/, '学习通网关暂时异常'],
  ];

  for (const [pattern, label] of knownHintPatterns) {
    if (pattern.test(plainText) || pattern.test(titleText)) {
      return `返回页面非有效作业列表（${label}）`;
    }
  }

  if (titleText && !/^(?:超星|学习通)$/.test(titleText)) {
    return `返回页面非有效作业列表（页面：${titleText}）`;
  }

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.pathname && parsed.pathname !== '/') {
        return `返回页面非有效作业列表（路径：${parsed.pathname}）`;
      }
    } catch {
      // Ignore malformed URL
    }
  }

  return '返回页面非有效作业列表';
}

function isSubmittedChaoxingStatus(statusText: string): boolean {
  const s = statusText.trim();
  return /(?:已完成|已提交|待批阅|批阅中|已批阅|待批改|已批改|已评分|已交|重做中|待互评|互评中|已互评)/.test(
    s
  );
}

function isExpiredChaoxingStatus(statusText: string): boolean {
  const s = statusText.trim();
  return /(?:已过期|(?<![未不])过期|重做过期|过期未[交提]|已截止|已结束|超时未[交提]|已超期|逾期(?:未[交提])?|截止未[交提]|已超时|作答已结束)/.test(
    s
  );
}

function isExpiredChaoxingTimeText(timeText: string): boolean {
  const t = timeText.trim();
  return /(?:已截止|已过期|已结束|已超期|已超时|已过截止时间|作答时间已过)/.test(t);
}

export interface ChaoxingWorkDetailInfo {
  dueAt: string | null;
  expired: boolean;
}

export function parseChaoxingWorkDetailHtml(
  html: string,
  nowMs = Date.now()
): ChaoxingWorkDetailInfo {
  if (!html || isChaoxingLoginHtml(html)) {
    return { dueAt: null, expired: false };
  }

  const visibleHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const pageText = stripHtmlTags(visibleHtml);
  if (!pageText) {
    return { dueAt: null, expired: false };
  }

  let dueAt: string | null = null;
  const labeledPatterns = [
    /(?:作答时间|开放时间|起止时间|答题时间|有效时间)\s*[:：]?\s*((?:\d{4}\s*[-/年]\s*)?\d{1,2}\s*[-/月]\s*\d{1,2}日?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*(?:至|到|~|～|—|–|\s-\s)\s*(?:\d{4}\s*[-/年]\s*)?\d{1,2}\s*[-/月]\s*\d{1,2}日?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?)/,
    /(?:截止时间|结束时间|提交截止|作答截止)\s*[:：]?\s*((?:\d{4}\s*[-/年]\s*)?\d{1,2}\s*[-/月]\s*\d{1,2}日?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?)/,
    /(?:作答时间|开放时间|截止时间)\s*[:：]?\s*(?:剩余|还有)\s*(?:\d+\s*天)?\s*(?:\d+\s*(?:小时|时))?\s*(?:\d+\s*(?:分钟|分))?/,
  ];

  for (const pattern of labeledPatterns) {
    const m = pageText.match(pattern);
    if (!m) continue;
    const candidate = m[1] ?? m[0];
    const parsed = parseChaoxingDeadlineText(candidate, nowMs);
    if (parsed) {
      dueAt = parsed;
      break;
    }
  }

  const dueMs = dueAt ? new Date(dueAt).getTime() : Number.NaN;
  const hasFutureDeadline = !Number.isNaN(dueMs) && dueMs >= nowMs;
  const hasPastDeadline = !Number.isNaN(dueMs) && dueMs < nowMs;
  const explicitExpiredText =
    /(?:作业已过期|作业已截止|已过截止时间|作答时间已过|超过截止时间|已超过作答时间|当前作业已结束|已超过提交时间)/.test(
      pageText
    );

  const expired = !hasFutureDeadline && (hasPastDeadline || explicitExpiredText);
  return { dueAt, expired };
}

function mapChaoxingStatus(statusText: string): TaskStatus {
  if (isSubmittedChaoxingStatus(statusText)) {
    return 'done';
  }
  return 'todo';
}

function extractWorkIdFromUrl(urlStr: string): string | null {
  const m =
    urlStr.match(/[?&]workId=([^&#]+)/i) ??
    urlStr.match(/[?&]workAnswerId=([^&#]+)/i) ??
    urlStr.match(/[?&]id=([^&#]+)/i);
  return m?.[1] ?? null;
}

function makeFallbackId(courseId: string, title: string, idx: number): string {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return `cx-${courseId}-${Math.abs(hash)}-${idx}`;
}

export function parseChaoxingWorkListHtml(
  html: string,
  courseName: string,
  courseId: string,
  baseUrl: string,
  nowMs = Date.now()
): ExternalTaskInput[] {
  const items: ExternalTaskInput[] = [];
  const seenExternalIds = new Set<string>();

  const liRegex = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = liRegex.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';

    const dataAttrMatch = attrs.match(/\b(?:data|data-url)=["']([^"']+)["']/i);
    const hrefMatch = inner.match(/\bhref=["']([^"']*(?:work|dowork|task)[^"']*)["']/i);
    const onclickMatch = inner.match(
      /\bonclick=["'][^"']*['"]([^'"]*(?:workId|dowork|work\/view)[^'"]*)['"]/i
    );
    const rawLink = dataAttrMatch?.[1] ?? hrefMatch?.[1] ?? onclickMatch?.[1] ?? '';

    const isWorkRow =
      Boolean(rawLink) ||
      /class=["'][^"']*(?:overHidden2|titTxt|status)[^"']*["']/i.test(inner);

    if (!isWorkRow) continue;

    const titleMatch =
      inner.match(
        /<(p|div|span|a|h[1-6])\b[^>]*class=["'][^"']*overHidden2[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
      ) ??
      inner.match(/class=["'][^"']*titTxt[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i) ??
      inner.match(/<p[^>]*class=["'][^"']*fl[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) ??
      inner.match(/<a[^>]*>([\s\S]*?)<\/a>/i);

    const rawTitleHtml = titleMatch
      ? titleMatch.length >= 3
        ? titleMatch[2]
        : titleMatch[1]
      : '';
    const title = rawTitleHtml ? stripHtmlTags(rawTitleHtml) : '';
    if (!title || title === '查看' || title === '做作业') continue;

    const statusMatch =
      inner.match(
        /<(p|div|span)\b[^>]*class=["'][^"']*status[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
      ) ?? inner.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);
    const rawStatusHtml = statusMatch
      ? statusMatch.length >= 3
        ? statusMatch[2]
        : statusMatch[1]
      : '';
    const statusRaw = rawStatusHtml ? stripHtmlTags(rawStatusHtml) : stripHtmlTags(inner);
    const submitted = isSubmittedChaoxingStatus(statusRaw);
    const status = mapChaoxingStatus(statusRaw);

    const timeMatch =
      inner.match(
        /<(div|p|span)\b[^>]*class=["'][^"']*time[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
      ) ?? inner.match(/截止时间[：:\s]*([^<\n]+)/i);
    const rawTimeHtml = timeMatch
      ? timeMatch.length >= 3
        ? timeMatch[2]
        : timeMatch[1]
      : '';
    const parsedTimeText = rawTimeHtml ? stripHtmlTags(rawTimeHtml) : '';
    const innerWithoutTitle = stripHtmlTags(inner).replace(title, '');
    const timeText = parsedTimeText || innerWithoutTitle;
    const dueAt =
      parseChaoxingDeadlineText(timeText, nowMs) ??
      parseChaoxingDeadlineText(innerWithoutTitle, nowMs);

    const dueMs = dueAt ? new Date(dueAt).getTime() : Number.NaN;
    const hasFutureDeadline = !Number.isNaN(dueMs) && dueMs >= nowMs;
    const hasPastDeadline = !Number.isNaN(dueMs) && dueMs < nowMs;
    const expired =
      !submitted &&
      !hasFutureDeadline &&
      (isExpiredChaoxingStatus(statusRaw) ||
        isExpiredChaoxingTimeText(timeText) ||
        hasPastDeadline);

    const fullUrl = rawLink ? resolveAbsoluteUrl(rawLink, baseUrl) : null;
    const workId = fullUrl ? extractWorkIdFromUrl(fullUrl) : null;
    const externalId = workId
      ? `chaoxing-${courseId}-${workId}`
      : makeFallbackId(courseId, title, idx);
    idx += 1;

    if (seenExternalIds.has(externalId)) continue;
    seenExternalIds.add(externalId);

    items.push({
      externalId,
      title,
      courseName,
      dueAt,
      priority: computePriorityFromDueAt(dueAt, nowMs) ?? 'low',
      status,
      ...(expired ? { expired: true } : {}),
      url: fullUrl,
    });
  }

  return items;
}
