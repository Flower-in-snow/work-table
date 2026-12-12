import {
  DEFAULT_SYNC_HOST,
  DEFAULT_SYNC_PORT,
  type BilibiliImportResponse,
  type BilibiliProgressPayload,
  type BilibiliWhitelistResponse,
  type ChaoxingAutoLoginPayloadRequest,
  type ChaoxingAutoLoginPayloadResponse,
  type ChaoxingAutoLoginReportPayload,
  type HealthResponse,
  type PingResponse,
  type TaskUpsertPayload,
  type TaskUpsertResponse,
} from '@workingtable/shared';

export interface ExtensionSyncConfig {
  port: number;
  token: string;
}

export type HealthCheckResult =
  | { status: 'connected'; data: HealthResponse }
  | { status: 'unauthorized'; message: string }
  | { status: 'unreachable'; message: string };

const CONFIG_STORAGE_KEY = 'workingtable_sync_config';
const SELECTED_COURSES_KEY = 'workingtable_chaoxing_selected_courses';

export async function getStoredConfig(): Promise<ExtensionSyncConfig> {
  const result = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  const raw = result[CONFIG_STORAGE_KEY] as Partial<ExtensionSyncConfig> | undefined;
  return {
    port: typeof raw?.port === 'number' ? raw.port : DEFAULT_SYNC_PORT,
    token: typeof raw?.token === 'string' ? raw.token : '',
  };
}

export async function saveStoredConfig(config: ExtensionSyncConfig): Promise<ExtensionSyncConfig> {
  const normalized: ExtensionSyncConfig = {
    port: Number.isInteger(config.port) ? config.port : DEFAULT_SYNC_PORT,
    token: config.token.trim(),
  };
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: normalized });
  return normalized;
}

export async function getSelectedChaoxingCourses(): Promise<string[] | null> {
  const result = await chrome.storage.local.get(SELECTED_COURSES_KEY);
  const raw = result[SELECTED_COURSES_KEY];
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : null;
}

export async function saveSelectedChaoxingCourses(keys: string[]): Promise<void> {
  await chrome.storage.local.set({ [SELECTED_COURSES_KEY]: keys });
}

function buildUrl(port: number, pathname: string): string {
  return `http://${DEFAULT_SYNC_HOST}:${port}${pathname}`;
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function checkHealth(config: ExtensionSyncConfig): Promise<HealthCheckResult> {
  if (!config.token.trim()) {
    return { status: 'unauthorized', message: '请先填入桌面端的本地鉴权 Token' };
  }

  try {
    const res = await fetch(buildUrl(config.port, '/api/health'), {
      method: 'GET',
      headers: authHeaders(config.token),
    });
    if (res.status === 401) {
      return { status: 'unauthorized', message: 'Token 不匹配，请从桌面端重新复制' };
    }
    if (!res.ok) {
      return { status: 'unreachable', message: `服务端返回异常状态 (${res.status})` };
    }
    const data = (await res.json()) as HealthResponse;
    return { status: 'connected', data };
  } catch {
    return {
      status: 'unreachable',
      message: '无法连接桌面端（请确认桌面端已启动且已开启本地同步服务）',
    };
  }
}

export async function sendPing(
  config: ExtensionSyncConfig,
  message = '浏览器扩展测试同步'
): Promise<{ ok: true; data: PingResponse } | { ok: false; message: string }> {
  try {
    const res = await fetch(buildUrl(config.port, '/api/ping'), {
      method: 'POST',
      headers: authHeaders(config.token),
      body: JSON.stringify({ source: 'chrome-extension', message }),
    });
    if (res.status === 401) {
      return { ok: false, message: 'Token 无效 (401)' };
    }
    if (!res.ok) {
      return { ok: false, message: `请求失败 (${res.status})` };
    }
    const data = (await res.json()) as PingResponse;
    return { ok: true, data };
  } catch {
    return { ok: false, message: '桌面端未连接或本地同步服务已关闭' };
  }
}

export async function pushTasks(
  config: ExtensionSyncConfig,
  payload: TaskUpsertPayload
): Promise<TaskUpsertResponse> {
  const res = await fetch(buildUrl(config.port, '/api/sync/tasks'), {
    method: 'POST',
    headers: authHeaders(config.token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errBody?.error || `Push tasks failed: ${res.status}`);
  }
  return (await res.json()) as TaskUpsertResponse;
}

export async function fetchBilibiliWhitelist(
  config: ExtensionSyncConfig
): Promise<BilibiliWhitelistResponse> {
  const res = await fetch(buildUrl(config.port, '/api/sync/bilibili/whitelist'), {
    method: 'GET',
    headers: authHeaders(config.token),
  });
  if (!res.ok) {
    throw new Error(`Fetch bilibili whitelist failed: ${res.status}`);
  }
  return (await res.json()) as BilibiliWhitelistResponse;
}

export async function pushBilibiliProgress(
  config: ExtensionSyncConfig,
  payload: BilibiliProgressPayload
): Promise<{ ok: boolean; matched: boolean; completed: boolean }> {
  const res = await fetch(buildUrl(config.port, '/api/sync/bilibili/progress'), {
    method: 'POST',
    headers: authHeaders(config.token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Push bilibili progress failed: ${res.status}`);
  }
  return (await res.json()) as { ok: boolean; matched: boolean; completed: boolean };
}

export async function importBilibiliUrl(
  config: ExtensionSyncConfig,
  url: string,
  preferCollection = true
): Promise<BilibiliImportResponse> {
  const res = await fetch(buildUrl(config.port, '/api/sync/bilibili/import'), {
    method: 'POST',
    headers: authHeaders(config.token),
    body: JSON.stringify({ url, preferCollection }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errBody?.error || `导入网课失败 (${res.status})`);
  }
  return (await res.json()) as BilibiliImportResponse;
}

export async function fetchChaoxingAutoLoginPayload(
  config: ExtensionSyncConfig,
  request: ChaoxingAutoLoginPayloadRequest
): Promise<ChaoxingAutoLoginPayloadResponse | null> {
  if (!config.token.trim()) return null;
  try {
    const res = await fetch(buildUrl(config.port, '/api/auth/chaoxing/login-payload'), {
      method: 'POST',
      headers: authHeaders(config.token),
      body: JSON.stringify(request),
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as ChaoxingAutoLoginPayloadResponse;
  } catch {
    return null;
  }
}

export async function reportChaoxingAutoLogin(
  config: ExtensionSyncConfig,
  payload: ChaoxingAutoLoginReportPayload
): Promise<void> {
  if (!config.token.trim()) return;
  try {
    await fetch(buildUrl(config.port, '/api/auth/chaoxing/report'), {
      method: 'POST',
      headers: authHeaders(config.token),
      body: JSON.stringify(payload),
    });
  } catch {
    // Ignore reporting failures when desktop is offline
  }
}
