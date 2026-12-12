import {
  CHAOXING_DEFAULT_TRANSFER_KEY,
  extractChaoxingTransferKey,
  isSafeChaoxingUrl,
} from '@workingtable/shared';

type PrepareAutoLoginResponse =
  | { status: 'skipped'; silent: true }
  | { status: 'paused_logout'; reason: string }
  | { status: 'cooldown'; reason: string }
  | { status: 'failed'; reason: string }
  | {
      status: 'ready';
      fid: string;
      unameEncrypted: string;
      passwordEncrypted: string;
      targetUrl: string;
      credentialVersion: number;
    };

const BANNER_ID = 'wt-chaoxing-autologin-pill';
let autoLoginRunning = false;

function removeBanner(): void {
  document.getElementById(BANNER_ID)?.remove();
}

function showBanner(options: {
  text: string;
  tone: 'info' | 'success' | 'warn';
  actionLabel?: string;
  onAction?: () => void;
  dismissible?: boolean;
}): void {
  removeBanner();

  const root = document.createElement('div');
  root.id = BANNER_ID;
  root.style.position = 'fixed';
  root.style.top = '16px';
  root.style.right = '16px';
  root.style.zIndex = '2147483647';
  root.style.maxWidth = '360px';
  root.style.padding = '10px 14px';
  root.style.borderRadius = '14px';
  root.style.display = 'flex';
  root.style.alignItems = 'center';
  root.style.gap = '10px';
  root.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", sans-serif';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.45';
  root.style.boxShadow = '0 10px 28px rgba(43, 38, 32, 0.14)';
  root.style.border =
    options.tone === 'warn'
      ? '1px solid rgba(181, 80, 60, 0.35)'
      : options.tone === 'success'
        ? '1px solid rgba(125, 154, 120, 0.45)'
        : '1px solid rgba(217, 119, 87, 0.35)';
  root.style.background = '#fbf9f4';
  root.style.color = '#2b2620';

  const dot = document.createElement('span');
  dot.style.width = '8px';
  dot.style.height = '8px';
  dot.style.borderRadius = '999px';
  dot.style.flexShrink = '0';
  dot.style.background =
    options.tone === 'warn'
      ? '#b5503c'
      : options.tone === 'success'
        ? '#7d9a78'
        : '#d97757';
  root.appendChild(dot);

  const label = document.createElement('span');
  label.textContent = options.text;
  label.style.flex = '1';
  root.appendChild(label);

  if (options.actionLabel && options.onAction) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.textContent = options.actionLabel;
    actionBtn.style.border = 'none';
    actionBtn.style.borderRadius = '999px';
    actionBtn.style.padding = '4px 10px';
    actionBtn.style.fontSize = '11px';
    actionBtn.style.fontWeight = '600';
    actionBtn.style.cursor = 'pointer';
    actionBtn.style.flexShrink = '0';
    actionBtn.style.background = '#c96442';
    actionBtn.style.color = '#fffaf5';
    actionBtn.addEventListener('click', options.onAction);
    root.appendChild(actionBtn);
  }

  if (options.dismissible !== false) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '关闭提示');
    closeBtn.style.border = 'none';
    closeBtn.style.background = 'transparent';
    closeBtn.style.color = '#8a8172';
    closeBtn.style.fontSize = '15px';
    closeBtn.style.lineHeight = '1';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.padding = '0 2px';
    closeBtn.style.flexShrink = '0';
    closeBtn.addEventListener('click', removeBanner);
    root.appendChild(closeBtn);
  }

  document.body?.appendChild(root);
}

function sendRuntimeMessage<T>(message: unknown): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res?: T) => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(res ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

function extractSafeReferUrl(): string | undefined {
  try {
    const u = new URL(window.location.href);
    const raw = u.searchParams.get('refer') ?? u.searchParams.get('redirect') ?? '';
    if (!raw) return undefined;
    const candidates = [raw];
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded !== raw) candidates.push(decoded);
    } catch {
      // ignore malformed URI sequence
    }
    for (const c of candidates) {
      if (isSafeChaoxingUrl(c)) {
        return c;
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function detectTransferKeyFromDocument(): string {
  try {
    const html = document.documentElement?.innerHTML ?? '';
    const extracted = extractChaoxingTransferKey(html);
    if (extracted) return extracted;
  } catch {
    // fallback
  }
  return CHAOXING_DEFAULT_TRANSFER_KEY;
}

async function triggerPassportAutoLogin(force = false): Promise<void> {
  if (autoLoginRunning) return;
  autoLoginRunning = true;

  const referUrl = extractSafeReferUrl();
  const transferKey = detectTransferKeyFromDocument();
  const fromLogoutReferrer = /\/logout\b/i.test(document.referrer || '');

  try {
    if (force) {
      showBanner({
        text: 'WorkingTable 正在自动登录学习通…',
        tone: 'info',
        dismissible: false,
      });
    }

    const prepared = await sendRuntimeMessage<PrepareAutoLoginResponse>({
      type: 'CHAOXING_AUTO_LOGIN_PREPARE',
      transferKey,
      currentUrl: window.location.href,
      referUrl,
      fromLogoutReferrer,
      force,
    });

    if (!prepared || prepared.status === 'skipped') {
      removeBanner();
      return;
    }

    if (prepared.status === 'paused_logout') {
      showBanner({
        text: prepared.reason || '检测到刚退出登录，已暂停本次自动登录',
        tone: 'info',
        actionLabel: '立即登录',
        onAction: () => {
          void triggerPassportAutoLogin(true);
        },
      });
      return;
    }

    if (prepared.status === 'cooldown' || prepared.status === 'failed') {
      showBanner({
        text: prepared.reason
          ? `自动登录未完成：${prepared.reason}（可直接扫码登录）`
          : '自动登录未完成，请直接扫码登录',
        tone: 'warn',
        actionLabel: '重试',
        onAction: () => {
          void triggerPassportAutoLogin(true);
        },
      });
      return;
    }

    showBanner({
      text: 'WorkingTable 正在自动登录学习通…',
      tone: 'info',
      dismissible: false,
    });

    const formBody = new URLSearchParams({
      fid: prepared.fid || '-1',
      uname: prepared.unameEncrypted,
      password: prepared.passwordEncrypted,
      refer: encodeURIComponent(prepared.targetUrl),
      t: 'true',
      forbidotherlogin: '0',
      validate: '',
      doubleFactorLogin: '0',
      independentId: '0',
    });

    // Execute same-origin POST so Origin/Referer/cookies match native Chaoxing login
    const res = await fetch('/fanyalogin', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: formBody.toString(),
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
      const reason = `学习通登录响应异常 (HTTP ${res.status})`;
      await sendRuntimeMessage({
        type: 'CHAOXING_AUTO_LOGIN_COMPLETE',
        success: false,
        credentialVersion: prepared.credentialVersion,
        targetUrl: prepared.targetUrl,
        reason,
      });
      showBanner({
        text: `自动登录未完成：${reason}（可直接扫码登录）`,
        tone: 'warn',
        actionLabel: '重试',
        onAction: () => {
          void triggerPassportAutoLogin(true);
        },
      });
      return;
    }

    if (parsed?.status === true) {
      await sendRuntimeMessage({
        type: 'CHAOXING_AUTO_LOGIN_COMPLETE',
        success: true,
        credentialVersion: prepared.credentialVersion,
        targetUrl: prepared.targetUrl,
      });
      showBanner({
        text: '自动登录成功，正在进入学习通页面…',
        tone: 'success',
        dismissible: false,
      });
      window.location.replace(prepared.targetUrl);
      return;
    }

    const reason =
      parsed?.msg2?.trim() ||
      parsed?.mes?.trim() ||
      parsed?.msg?.trim() ||
      '学习通登录未通过，请直接扫码登录';
    const needsCaptcha = /(?:验证码|滑块|安全验证|validate|图形验证)/i.test(reason);

    await sendRuntimeMessage({
      type: 'CHAOXING_AUTO_LOGIN_COMPLETE',
      success: false,
      credentialVersion: prepared.credentialVersion,
      targetUrl: prepared.targetUrl,
      reason,
      needsCaptcha,
    });

    showBanner({
      text: `自动登录未完成：${reason}（可直接扫码登录）`,
      tone: 'warn',
      actionLabel: '重试',
      onAction: () => {
        void triggerPassportAutoLogin(true);
      },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : '网络请求异常';
    showBanner({
      text: `自动登录异常：${reason}（可直接扫码登录）`,
      tone: 'warn',
      actionLabel: '重试',
      onAction: () => {
        void triggerPassportAutoLogin(true);
      },
    });
  } finally {
    autoLoginRunning = false;
  }
}

function handlePassportPageIfApplicable(): boolean {
  if (window.self !== window.top) return false;
  if (window.location.hostname.toLowerCase() !== 'passport2.chaoxing.com') {
    return false;
  }

  const pathname = window.location.pathname.toLowerCase();
  if (pathname.includes('/logout')) {
    chrome.runtime.sendMessage({ type: 'CHAOXING_RECORD_LOGOUT' });
    return true;
  }

  if (/^\/(?:login|newlogin|mlogin)\b/i.test(pathname)) {
    void triggerPassportAutoLogin(false);
    return true;
  }

  return false;
}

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

  chrome.runtime.sendMessage({
    type: 'CHAOXING_WORK_PAGE_HTML',
    url: href,
    courseId,
    courseName,
    html: document.documentElement.outerHTML,
  });
}

if (!handlePassportPageIfApplicable()) {
  // Delay slightly so Chaoxing JS finishes populating the homework list DOM
  window.setTimeout(() => {
    checkAndPushCurrentWorkPage();
  }, 1200);
}
