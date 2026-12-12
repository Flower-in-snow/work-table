import { isSafeChaoxingUrl } from '@workingtable/shared';
import {
  fetchChaoxingAutoLoginPayload,
  getStoredConfig,
  reportChaoxingAutoLogin,
} from '../client/syncClient.js';

const AUTH_GUARD_STORAGE_KEY = 'workingtable_chaoxing_auth_guard_v1';
const PERSIST_COOKIE_DAYS = 30;
const MIN_REMAINING_PERSIST_SEC = 20 * 86400;
const LOGOUT_PAUSE_MS = 10 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 5 * 60 * 1000;
const LOOP_DETECT_MS = 12 * 1000;

const CHAOXING_AUTH_COOKIE_NAMES = new Set([
  'UID',
  '_uid',
  'uf',
  '_d',
  'vc',
  'vc2',
  'vc3',
  'fid',
  'DSSTASH_LOG',
  'k8s',
  'xxtenc',
  'cx_p_token',
  'p_auth_token',
  'sso_puid',
  'lv',
  'token',
  'route',
]);

const CORE_LOGOUT_COOKIE_NAMES = new Set(['UID', '_uid', 'vc3']);

interface ChaoxingAuthGuardState {
  lastLogoutAt?: number;
  lastSuccessAt?: number;
  failedAt?: number;
  failedCredentialVersion?: number;
  failedReason?: string;
  failedNeedsCaptcha?: boolean;
  failedIsCredentialError?: boolean;
}

export interface ChaoxingAutoLoginPrepareInput {
  transferKey?: string;
  currentUrl: string;
  referUrl?: string;
  fromLogoutReferrer?: boolean;
  force?: boolean;
}

export type ChaoxingAutoLoginPrepareResult =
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

export interface ChaoxingAutoLoginCompleteInput {
  success: boolean;
  credentialVersion: number;
  targetUrl: string;
  reason?: string;
  needsCaptcha?: boolean;
}

const recentlyPersistedCookieKeys = new Map<string, number>();

async function readGuardState(): Promise<ChaoxingAuthGuardState> {
  try {
    const res = await chrome.storage.local.get(AUTH_GUARD_STORAGE_KEY);
    const raw = res[AUTH_GUARD_STORAGE_KEY];
    return raw && typeof raw === 'object' ? (raw as ChaoxingAuthGuardState) : {};
  } catch {
    return {};
  }
}

async function writeGuardState(next: ChaoxingAuthGuardState): Promise<void> {
  try {
    await chrome.storage.local.set({ [AUTH_GUARD_STORAGE_KEY]: next });
  } catch {
    // Ignore storage write errors
  }
}

export async function recordChaoxingLogout(): Promise<void> {
  const current = await readGuardState();
  await writeGuardState({
    ...current,
    lastLogoutAt: Date.now(),
  });
}

function isChaoxingDomain(domain: string): boolean {
  const cleaned = domain.replace(/^\.+/, '').toLowerCase();
  return cleaned === 'chaoxing.com' || cleaned.endsWith('.chaoxing.com');
}

function buildCookieUrl(cookie: chrome.cookies.Cookie): string {
  const host = cookie.domain.replace(/^\.+/, '');
  const cookiePath = cookie.path && cookie.path.startsWith('/') ? cookie.path : '/';
  return `https://${host}${cookiePath}`;
}

export async function persistSingleChaoxingCookie(
  cookie: chrome.cookies.Cookie,
  days = PERSIST_COOKIE_DAYS
): Promise<boolean> {
  if (!chrome.cookies?.set) return false;
  if (!cookie.value || !CHAOXING_AUTH_COOKIE_NAMES.has(cookie.name)) return false;
  if (!isChaoxingDomain(cookie.domain)) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !cookie.session &&
    typeof cookie.expirationDate === 'number' &&
    cookie.expirationDate > nowSec + MIN_REMAINING_PERSIST_SEC
  ) {
    return false;
  }

  const dedupeKey = `${cookie.storeId ?? ''}|${cookie.domain}|${cookie.path}|${cookie.name}|${cookie.value}`;
  const lastPersisted = recentlyPersistedCookieKeys.get(dedupeKey) ?? 0;
  if (Date.now() - lastPersisted < 5000) {
    return false;
  }
  recentlyPersistedCookieKeys.set(dedupeKey, Date.now());
  if (recentlyPersistedCookieKeys.size > 120) {
    const cutoff = Date.now() - 10_000;
    for (const [k, ts] of recentlyPersistedCookieKeys.entries()) {
      if (ts < cutoff) recentlyPersistedCookieKeys.delete(k);
    }
  }

  const targetExpiration = nowSec + days * 86400;
  const details: chrome.cookies.SetDetails = {
    url: buildCookieUrl(cookie),
    name: cookie.name,
    value: cookie.value,
    path: cookie.path || '/',
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    storeId: cookie.storeId,
    expirationDate: targetExpiration,
  };

  if (!cookie.hostOnly && !cookie.name.startsWith('__Host-')) {
    details.domain = cookie.domain;
  }

  try {
    await chrome.cookies.set(details);
    return true;
  } catch {
    return false;
  }
}

export async function persistAllChaoxingSessionCookies(
  days = PERSIST_COOKIE_DAYS
): Promise<number> {
  if (!chrome.cookies?.getAll) return 0;
  try {
    const all = await chrome.cookies.getAll({ domain: 'chaoxing.com' });
    let persisted = 0;
    for (const cookie of all) {
      if (await persistSingleChaoxingCookie(cookie, days)) {
        persisted += 1;
      }
    }
    return persisted;
  } catch {
    return 0;
  }
}

export function installChaoxingCookiePersistenceListeners(): void {
  if (chrome.cookies?.onChanged) {
    chrome.cookies.onChanged.addListener((changeInfo) => {
      const { cookie, removed, cause } = changeInfo;
      if (!isChaoxingDomain(cookie.domain)) return;

      if (removed) {
        if (cause === 'explicit' && CORE_LOGOUT_COOKIE_NAMES.has(cookie.name)) {
          void recordChaoxingLogout();
        }
        return;
      }

      if (CHAOXING_AUTH_COOKIE_NAMES.has(cookie.name)) {
        void persistSingleChaoxingCookie(cookie, PERSIST_COOKIE_DAYS);
      }
    });
  }

  if (chrome.tabs?.onUpdated) {
    chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
      if (!changeInfo.url) return;
      if (/passport2\.chaoxing\.com\/logout\b/i.test(changeInfo.url)) {
        void recordChaoxingLogout();
      }
    });
  }
}

export async function prepareChaoxingAutoLogin(
  input: ChaoxingAutoLoginPrepareInput
): Promise<ChaoxingAutoLoginPrepareResult> {
  const config = await getStoredConfig();
  if (!config.token.trim()) {
    return { status: 'skipped', silent: true };
  }

  const payload = await fetchChaoxingAutoLoginPayload(config, {
    transferKey: input.transferKey,
    currentUrl: input.currentUrl,
    referUrl: input.referUrl,
  });

  if (
    !payload ||
    !payload.enabled ||
    !payload.hasCredentials ||
    !payload.unameEncrypted ||
    !payload.passwordEncrypted
  ) {
    return { status: 'skipped', silent: true };
  }

  const now = Date.now();
  const guard = await readGuardState();
  const bypassLogoutPause = Boolean(input.force || payload.fromWorkingTableJump);

  if (input.fromLogoutReferrer && !bypassLogoutPause) {
    await recordChaoxingLogout();
    return {
      status: 'paused_logout',
      reason: '检测到刚主动退出学习通，已暂停本次自动登录',
    };
  }

  if (
    !bypassLogoutPause &&
    typeof guard.lastLogoutAt === 'number' &&
    now - guard.lastLogoutAt < LOGOUT_PAUSE_MS
  ) {
    return {
      status: 'paused_logout',
      reason: '检测到刚退出学习通，已暂停自动登录',
    };
  }

  if (
    !input.force &&
    typeof guard.lastSuccessAt === 'number' &&
    now - guard.lastSuccessAt < LOOP_DETECT_MS
  ) {
    const loopReason = '刚完成自动登录却再次回到登录页，已暂停重试防止循环，请扫码登录';
    await writeGuardState({
      ...guard,
      failedAt: now,
      failedCredentialVersion: payload.credentialVersion,
      failedReason: loopReason,
      failedIsCredentialError: false,
    });
    return { status: 'failed', reason: loopReason };
  }

  if (!input.force && guard.failedCredentialVersion === payload.credentialVersion) {
    if (guard.failedIsCredentialError) {
      return {
        status: 'cooldown',
        reason: guard.failedReason || '上次自动登录账号或密码校验未通过，请在桌面端更新后重试',
      };
    }
    if (typeof guard.failedAt === 'number' && now - guard.failedAt < TRANSIENT_COOLDOWN_MS) {
      return {
        status: 'cooldown',
        reason: guard.failedReason || '自动登录处于短暂冷却中，可直接扫码或点击重试',
      };
    }
  }

  const resolvedTarget =
    (payload.targetUrl && isSafeChaoxingUrl(payload.targetUrl) ? payload.targetUrl : null) ??
    (input.referUrl && isSafeChaoxingUrl(input.referUrl) ? input.referUrl : null) ??
    'https://i.chaoxing.com';

  return {
    status: 'ready',
    fid: payload.fid || '-1',
    unameEncrypted: payload.unameEncrypted,
    passwordEncrypted: payload.passwordEncrypted,
    targetUrl: resolvedTarget,
    credentialVersion: payload.credentialVersion,
  };
}

export async function completeChaoxingAutoLogin(
  input: ChaoxingAutoLoginCompleteInput
): Promise<{ persistedCookies: number }> {
  const config = await getStoredConfig();
  if (input.success) {
    const persistedCookies = await persistAllChaoxingSessionCookies(PERSIST_COOKIE_DAYS);
    await writeGuardState({
      lastSuccessAt: Date.now(),
    });
    void reportChaoxingAutoLogin(config, {
      success: true,
      targetUrl: input.targetUrl,
    });
    return { persistedCookies };
  }

  const reason = input.reason?.trim() || '学习通登录未通过，请直接扫码登录';
  const needsCaptcha =
    Boolean(input.needsCaptcha) || /(?:验证码|滑块|安全验证|validate|图形验证)/i.test(reason);
  const isCredentialError =
    !needsCaptcha && /(?:密码|账号|手机号|用户名|不存在|冻结|锁定)/i.test(reason);

  await writeGuardState({
    failedAt: Date.now(),
    failedCredentialVersion: input.credentialVersion,
    failedReason: reason,
    failedNeedsCaptcha: needsCaptcha,
    failedIsCredentialError: isCredentialError,
  });
  void reportChaoxingAutoLogin(config, {
    success: false,
    reason,
    targetUrl: input.targetUrl,
  });
  return { persistedCookies: 0 };
}
