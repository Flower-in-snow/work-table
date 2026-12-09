import {
  computePriorityFromDueAt,
  type ExternalTaskInput,
  type TaskStatus,
} from '@workingtable/shared';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MIN_MS = 60 * 1000;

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

  // 4. Short date-time: MM-DD HH:mm
  const shortMatch = text.match(/(\d{1,2})\s*[-/月]\s*(\d{1,2})日?\s*(\d{1,2}):(\d{2})/);
  if (shortMatch) {
    const nowDate = new Date(nowMs);
    const dt = new Date(
      nowDate.getFullYear(),
      Number(shortMatch[1]) - 1,
      Number(shortMatch[2]),
      Number(shortMatch[3]),
      Number(shortMatch[4]),
      0
    );
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString();
    }
  }

  return null;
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
  for (const pattern of jsPatterns) {
    const m = normalized.match(pattern);
    const target = m?.[1]?.trim();
    if (!target || target.startsWith('javascript:') || target.startsWith('#')) {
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

export function isValidChaoxingWorkListHtml(html: string): boolean {
  if (!html || html.trim().length < 20) return false;
  if (
    /(?:passport2\.chaoxing\.com|<title>\s*用户登录\s*<\/title>|404 Not Found|参数错误|非法请求|很抱歉，您访问的页面不存在)/i.test(
      html
    )
  ) {
    return false;
  }
  return /(?:bottomList|ulDiv|workId|workAnswerId|dowork|暂无作业|没有作业|作业列表|myWork)/i.test(
    html
  );
}

function mapChaoxingStatus(statusText: string): TaskStatus {
  const s = statusText.trim();
  if (/(?:已完成|已提交|待批阅|已批阅|已交|重做中)/.test(s)) {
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

  // Match all <li> blocks that look like homework rows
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

    // Title extraction: balanced outer tag so nested <span>/<i> inside .overHidden2 isn't truncated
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

    // Status extraction (balanced outer tag)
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
    const status = mapChaoxingStatus(statusRaw);

    // Deadline extraction: balanced <div/p/span class="time ..."> so nested <span><i>...</i>剩余 ...</span> isn't truncated
    const timeMatch =
      inner.match(
        /<(div|p|span)\b[^>]*class=["'][^"']*time[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
      ) ?? inner.match(/截止时间[：:\s]*([^<\n]+)/i);
    const rawTimeHtml = timeMatch
      ? timeMatch.length >= 3
        ? timeMatch[2]
        : timeMatch[1]
      : '';
    const timeText = rawTimeHtml ? stripHtmlTags(rawTimeHtml) : stripHtmlTags(inner);
    const dueAt =
      parseChaoxingDeadlineText(timeText, nowMs) ??
      parseChaoxingDeadlineText(stripHtmlTags(inner), nowMs);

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
      url: fullUrl,
    });
  }

  return items;
}
