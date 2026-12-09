function checkAndPushCurrentWorkPage(): void {
  const href = window.location.href;
  if (!/(?:work\/list|work\/dowork|work\/getAllWork)/i.test(href)) {
    return;
  }

  let courseId = 'current';
  try {
    const u = new URL(href);
    courseId =
      u.searchParams.get('courseId') ??
      u.searchParams.get('courseid') ??
      'current';
  } catch {
    // ignore
  }

  const titleEl = document.querySelector('.courseName, .header-title, .nav-title, h1, title');
  const courseName =
    (titleEl?.textContent ?? document.title ?? '学习通当前课程')
      .replace(/\s+/g, ' ')
      .trim() || '学习通当前课程';

  chrome.runtime.sendMessage({
    type: 'CHAOXING_WORK_PAGE_HTML',
    url: href,
    courseId,
    courseName,
    html: document.documentElement.outerHTML,
  });
}

// Delay slightly so Chaoxing JS finishes populating the homework list DOM
window.setTimeout(() => {
  checkAndPushCurrentWorkPage();
}, 1200);
