interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  expiresAtMs: number | null;
  secure: boolean;
}

function splitCombinedSetCookieHeader(header: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let inExpires = false;

  for (let i = 0; i < header.length; i += 1) {
    if (!inExpires && header.slice(i, i + 8).toLowerCase() === 'expires=') {
      inExpires = true;
      i += 7;
      continue;
    }
    const ch = header[i];
    if (inExpires && ch === ';') {
      inExpires = false;
      continue;
    }
    if (!inExpires && ch === ',') {
      const candidate = header.slice(start, i).trim();
      if (candidate) parts.push(candidate);
      start = i + 1;
    }
  }

  const tail = header.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function getSetCookieHeaders(headers: Headers): string[] {
  const maybeGetSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof maybeGetSetCookie === 'function') {
    return maybeGetSetCookie.call(headers);
  }
  const combined = headers.get('set-cookie');
  return combined ? splitCombinedSetCookieHeader(combined) : [];
}

function domainMatches(requestHost: string, cookie: StoredCookie): boolean {
  const host = requestHost.toLowerCase();
  const domain = cookie.domain.toLowerCase();
  if (cookie.hostOnly) {
    return host === domain;
  }
  return host === domain || host.endsWith(`.${domain}`);
}

function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (!cookiePath || cookiePath === '/') return true;
  if (requestPath === cookiePath) return true;
  if (requestPath.startsWith(cookiePath)) {
    return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
  }
  return false;
}

export class SimpleCookieJar {
  private readonly cookies = new Map<string, StoredCookie>();

  private makeKey(domain: string, path: string, name: string): string {
    return `${domain.toLowerCase()}|${path}|${name}`;
  }

  storeFromResponse(requestUrl: string, headers: Headers, nowMs = Date.now()): void {
    const rawCookies = getSetCookieHeaders(headers);
    if (rawCookies.length === 0) return;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(requestUrl);
    } catch {
      return;
    }

    for (const raw of rawCookies) {
      const segments = raw
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length === 0) continue;

      const eqIdx = segments[0].indexOf('=');
      if (eqIdx <= 0) continue;

      const name = segments[0].slice(0, eqIdx).trim();
      const value = segments[0].slice(eqIdx + 1).trim();
      if (!name) continue;

      let domain = parsedUrl.hostname.toLowerCase();
      let hostOnly = true;
      let cookiePath = '/';
      let expiresAtMs: number | null = null;
      let secure = false;

      for (let i = 1; i < segments.length; i += 1) {
        const attr = segments[i];
        const attrEq = attr.indexOf('=');
        const attrName = (attrEq >= 0 ? attr.slice(0, attrEq) : attr).trim().toLowerCase();
        const attrVal = attrEq >= 0 ? attr.slice(attrEq + 1).trim() : '';

        if (attrName === 'domain' && attrVal) {
          domain = attrVal.replace(/^\.+/, '').toLowerCase();
          hostOnly = false;
        } else if (attrName === 'path' && attrVal) {
          cookiePath = attrVal;
        } else if (attrName === 'max-age' && attrVal) {
          const secs = Number(attrVal);
          if (Number.isFinite(secs)) {
            expiresAtMs = secs <= 0 ? 0 : nowMs + secs * 1000;
          }
        } else if (attrName === 'expires' && attrVal && expiresAtMs === null) {
          const ts = Date.parse(attrVal);
          if (!Number.isNaN(ts)) {
            expiresAtMs = ts;
          }
        } else if (attrName === 'secure') {
          secure = true;
        }
      }

      const key = this.makeKey(domain, cookiePath, name);
      if (expiresAtMs !== null && expiresAtMs <= nowMs) {
        this.cookies.delete(key);
        continue;
      }

      this.cookies.set(key, {
        name,
        value,
        domain,
        hostOnly,
        path: cookiePath,
        expiresAtMs,
        secure,
      });
    }
  }

  getCookieHeader(requestUrl: string, nowMs = Date.now()): string {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(requestUrl);
    } catch {
      return '';
    }

    const isHttps = parsedUrl.protocol === 'https:';
    const matched: StoredCookie[] = [];

    for (const [key, cookie] of this.cookies.entries()) {
      if (cookie.expiresAtMs !== null && cookie.expiresAtMs <= nowMs) {
        this.cookies.delete(key);
        continue;
      }
      if (cookie.secure && !isHttps) continue;
      if (!domainMatches(parsedUrl.hostname, cookie)) continue;
      if (!pathMatches(parsedUrl.pathname || '/', cookie.path)) continue;
      matched.push(cookie);
    }

    // Prefer longer path first, deduplicate by cookie name
    matched.sort((a, b) => b.path.length - a.path.length);
    const seen = new Set<string>();
    const pairs: string[] = [];
    for (const c of matched) {
      if (seen.has(c.name)) continue;
      seen.add(c.name);
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join('; ');
  }

  hasChaoxingAuthCookies(nowMs = Date.now()): boolean {
    const names = new Set<string>();
    for (const [key, cookie] of this.cookies.entries()) {
      if (cookie.expiresAtMs !== null && cookie.expiresAtMs <= nowMs) {
        this.cookies.delete(key);
        continue;
      }
      if (
        cookie.domain === 'chaoxing.com' ||
        cookie.domain.endsWith('.chaoxing.com')
      ) {
        names.add(cookie.name);
      }
    }
    const hasUid = names.has('_uid') || names.has('UID');
    const hasToken = names.has('vc3') || names.has('uf') || names.has('_d');
    return hasUid && hasToken;
  }

  clear(): void {
    this.cookies.clear();
  }
}
