import type { ChaoxingCourseSummary } from '@workingtable/shared';

/**
 * Self-contained DOM scanner injected into all frames of a Chaoxing tab via
 * `chrome.scripting.executeScript`. MUST NOT reference external imports/closures.
 */
export function scanChaoxingFrameForCourses(): ChaoxingCourseSummary[] {
  const results: ChaoxingCourseSummary[] = [];
  const seen = new Set<string>();

  const parseQuery = (rawUrl: string) => {
    try {
      const u = new URL(rawUrl, window.location.href);
      return {
        url: u.toString(),
        courseId:
          u.searchParams.get('courseId') ??
          u.searchParams.get('courseid') ??
          '',
        clazzId:
          u.searchParams.get('clazzid') ??
          u.searchParams.get('classId') ??
          '',
        cpi: u.searchParams.get('cpi') ?? '',
      };
    } catch {
      return null;
    }
  };

  // Strategy A: Chaoxing mooc2-ans course cards (li.course / .course-list .course)
  const cardNodes = Array.from(
    document.querySelectorAll('li.course, .course-list .course, div.course, li[courseid]')
  );

  for (const card of cardNodes) {
    const linkEl =
      card.querySelector<HTMLAnchorElement>(
        'a[href*="stucoursemiddle"], a[href*="mycourse/stu"], a[href*="studentcourse"]'
      ) ??
      card.querySelector<HTMLAnchorElement>(
        'a[href*="courseId"], a[href*="courseid"], a.color1, h3 a'
      );
    const rawHref = linkEl?.getAttribute('href') ?? '';
    const parsed = rawHref ? parseQuery(rawHref) : null;

    const getHiddenVal = (names: string[]) => {
      for (const n of names) {
        const el = card.querySelector<HTMLInputElement>(
          `input[name="${n}"], input[id="${n}"]`
        );
        if (el?.value) return el.value.trim();
      }
      return '';
    };

    const courseId =
      card.getAttribute('courseid') ||
      card.getAttribute('data-courseid') ||
      getHiddenVal(['courseId', 'courseid']) ||
      parsed?.courseId ||
      '';
    const clazzId =
      card.getAttribute('clazzid') ||
      card.getAttribute('data-clazzid') ||
      getHiddenVal(['clazzId', 'clazzid', 'classId']) ||
      parsed?.clazzId ||
      '';
    const cpi =
      card.getAttribute('cpi') ||
      card.getAttribute('data-cpi') ||
      getHiddenVal(['cpi']) ||
      parsed?.cpi ||
      '';

    if (!courseId) continue;

    const nameEl = card.querySelector(
      '.course-name, span.course-name, .course-info h3, h3 a, .Mconright h3 a'
    );
    const courseName = (
      nameEl?.getAttribute('title') ||
      nameEl?.textContent ||
      linkEl?.getAttribute('title') ||
      linkEl?.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim();

    if (!courseName) continue;

    const textLines = (card.textContent ?? '')
      .split(/\r?\n/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const openTime =
      textLines.find((line) => line.includes('开课时间')) ?? '';

    const teacherEl = card.querySelector('.line2, .color3, .course-info p');
    const teacherRaw = (teacherEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const teacherName =
      teacherRaw && !teacherRaw.includes('开课时间')
        ? teacherRaw
        : textLines.find(
            (l) =>
              l !== courseName &&
              !l.includes('开课时间') &&
              !l.includes('大学') &&
              !l.includes('学院') &&
              l.length <= 20
          ) ?? '';

    const courseUrl =
      parsed?.url ||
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

  // Strategy B: Fallback anchor scan if card selectors didn't match
  if (results.length === 0) {
    const anchors = Array.from(
      document.querySelectorAll<HTMLAnchorElement>(
        'a[href*="courseId="], a[href*="courseid="]'
      )
    );
    for (const a of anchors) {
      const parsed = parseQuery(a.getAttribute('href') ?? '');
      if (!parsed || !parsed.courseId) continue;
      const courseName = (a.getAttribute('title') || a.textContent || '')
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

/**
 * Self-contained DOM scanner to check if the current frame is a Chaoxing homework list page.
 * MUST NOT reference external imports/closures.
 */
export function scanChaoxingFrameForCurrentPageWorks(): {
  courseName: string;
  courseId: string;
  html: string;
  url: string;
} | null {
  const href = window.location.href;
  if (!/(?:work\/list|work\/dowork|work\/getAllWork)/i.test(href)) {
    return null;
  }
  const u = new URL(href);
  const courseId =
    u.searchParams.get('courseId') ??
    u.searchParams.get('courseid') ??
    'current';
  const genericTitles = new Set(['作业列表', '作业', '学习通', '学习通当前课程', '课程作业']);
  const titleCandidates = [
    document.querySelector('.courseName')?.textContent,
    document.querySelector('.course-name')?.textContent,
    document.querySelector('.header-title')?.textContent,
    document.querySelector('.nav-title')?.textContent,
    document.querySelector('h1')?.textContent,
    document.title,
  ];
  const courseName =
    titleCandidates
      .map((t) => (t ?? '').replace(/\s+/g, ' ').trim())
      .find((t) => Boolean(t) && !genericTitles.has(t)) || '学习通当前课程';

  return {
    courseName,
    courseId,
    html: document.documentElement.outerHTML,
    url: href,
  };
}
