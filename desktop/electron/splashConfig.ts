import fs from 'node:fs';
import path from 'node:path';
import type { ThemeMode } from '@workingtable/shared';

export interface SplashConfigFile {
  version: 1;
  enabled: boolean;
  theme: ThemeMode | null;
}

const DEFAULT_CONFIG: SplashConfigFile = {
  version: 1,
  enabled: true,
  theme: null,
};

function isValidTheme(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function readSplashConfig(filePath: string): SplashConfigFile {
  try {
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_CONFIG };
    }
    return {
      version: 1,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      theme: isValidTheme(parsed.theme) ? parsed.theme : null,
    };
  } catch (err) {
    console.warn('[Splash] Failed to read splash.json, using defaults:', err);
    return { ...DEFAULT_CONFIG };
  }
}

export function writeSplashConfigAtomic(
  filePath: string,
  patch: Partial<Pick<SplashConfigFile, 'enabled' | 'theme'>>
): SplashConfigFile {
  const current = readSplashConfig(filePath);
  const next: SplashConfigFile = {
    version: 1,
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    theme: patch.theme !== undefined ? (isValidTheme(patch.theme) ? patch.theme : null) : current.theme,
  };

  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    try {
      fs.renameSync(tmpPath, filePath);
    } catch {
      // On Windows, rename over an existing file can occasionally fail if locked briefly; fallback copy+unlink.
      fs.copyFileSync(tmpPath, filePath);
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  } catch (err) {
    console.warn('[Splash] Failed to write splash.json:', err);
  }

  return next;
}

export function resolveSplashTheme(
  configTheme: ThemeMode | null,
  systemPrefersDark: boolean
): ThemeMode {
  if (configTheme === 'light' || configTheme === 'dark') {
    return configTheme;
  }
  return systemPrefersDark ? 'dark' : 'light';
}
