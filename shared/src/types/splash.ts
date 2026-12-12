import type { ThemeMode } from './sync.js';

export const SPLASH_IPC = {
  RENDERER_READY: 'app:rendererReady',
  GET_LAUNCH_STATE: 'splash:getLaunchState',
  DONE: 'splash:done',
  GET_CONFIG: 'splash:getConfig',
  SET_ENABLED: 'splash:setEnabled',
  REPLAY: 'splash:replay',
  INIT: 'splash:init',
  MAIN_READY: 'splash:mainReady',
  HANDOFF_COMPLETE: 'splash:handoffComplete',
  ABORT: 'splash:abort',
} as const;

export interface SplashRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SplashAnchors {
  logoRect: SplashRect;
  wordmarkRect: SplashRect;
}

export type SplashMode = 'launch' | 'replay';

export interface SplashInitPayload {
  theme: ThemeMode;
  reducedMotion?: boolean;
  mode: SplashMode;
  maximized?: boolean;
}

export interface SplashLaunchState {
  active: boolean;
}

export interface SplashConfigState {
  enabled: boolean;
}

/**
 * Fallback anchor coordinates relative to Electron window client area
 * (integrated frameless layout: Sidebar brand header px-6 pt-5 -> logo at (24, 20), 34x34).
 */
export const FALLBACK_SPLASH_ANCHORS: SplashAnchors = {
  logoRect: { left: 24, top: 20, width: 34, height: 34 },
  wordmarkRect: { left: 70, top: 23, width: 108, height: 17 },
};
