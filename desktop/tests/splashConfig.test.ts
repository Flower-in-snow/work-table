import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  readSplashConfig,
  resolveSplashTheme,
  writeSplashConfigAtomic,
} from '../electron/splashConfig.js';

const tempDirs: string[] = [];

function makeTempConfigPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-splash-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'splash.json');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('splashConfig', () => {
  it('returns default enabled=true and theme=null when splash.json is missing', () => {
    const cfgPath = makeTempConfigPath();
    expect(readSplashConfig(cfgPath)).toEqual({
      version: 1,
      enabled: true,
      theme: null,
    });
  });

  it('recovers cleanly when splash.json is corrupt', () => {
    const cfgPath = makeTempConfigPath();
    fs.writeFileSync(cfgPath, '{not valid json', 'utf8');
    expect(readSplashConfig(cfgPath)).toEqual({
      version: 1,
      enabled: true,
      theme: null,
    });
  });

  it('writes atomically and merges partial updates', () => {
    const cfgPath = makeTempConfigPath();
    const first = writeSplashConfigAtomic(cfgPath, { theme: 'dark' });
    expect(first).toEqual({ version: 1, enabled: true, theme: 'dark' });

    const second = writeSplashConfigAtomic(cfgPath, { enabled: false });
    expect(second).toEqual({ version: 1, enabled: false, theme: 'dark' });

    expect(readSplashConfig(cfgPath)).toEqual({
      version: 1,
      enabled: false,
      theme: 'dark',
    });
  });

  it('resolves theme from config or falls back to system dark mode', () => {
    expect(resolveSplashTheme('light', true)).toBe('light');
    expect(resolveSplashTheme('dark', false)).toBe('dark');
    expect(resolveSplashTheme(null, true)).toBe('dark');
    expect(resolveSplashTheme(null, false)).toBe('light');
  });
});
