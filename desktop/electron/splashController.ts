import path from 'node:path';
import { BrowserWindow, screen, type Rectangle } from 'electron';
import {
  FALLBACK_SPLASH_ANCHORS,
  SPLASH_IPC,
  type SplashAnchors,
  type SplashInitPayload,
  type SplashMode,
  type SplashRect,
  type ThemeMode,
} from '@workingtable/shared';

const READY_TO_SHOW_TIMEOUT_MS = 1000;
const INIT_ABORT_TIMEOUT_MS = 15_000;
const RENDERER_READY_FALLBACK_MS = 4_000;
const HANDOFF_SAFETY_TIMEOUT_MS = 8_000;
const ABORT_SAFETY_TIMEOUT_MS = 1_500;
const DWM_SURFACE_SETTLE_MS = 80;

export function computeInitialWindowBounds(): Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  const width = workArea.width >= 960 ? Math.min(1200, workArea.width) : workArea.width;
  const height = workArea.height >= 640 ? Math.min(780, workArea.height) : workArea.height;
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + (workArea.height - height) / 2);
  return { x, y, width, height };
}

function isValidRect(rect: unknown): rect is SplashRect {
  if (!rect || typeof rect !== 'object') return false;
  const r = rect as Record<string, unknown>;
  return (
    typeof r.left === 'number' &&
    typeof r.top === 'number' &&
    typeof r.width === 'number' &&
    typeof r.height === 'number' &&
    Number.isFinite(r.left) &&
    Number.isFinite(r.top) &&
    r.width > 0 &&
    r.height > 0
  );
}

function normalizeAnchors(raw?: Partial<SplashAnchors> | null): SplashAnchors {
  return {
    logoRect: isValidRect(raw?.logoRect) ? raw.logoRect : { ...FALLBACK_SPLASH_ANCHORS.logoRect },
    wordmarkRect: isValidRect(raw?.wordmarkRect)
      ? raw.wordmarkRect
      : { ...FALLBACK_SPLASH_ANCHORS.wordmarkRect },
  };
}

function offsetAnchors(
  anchors: SplashAnchors,
  dx: number,
  dy: number
): SplashAnchors {
  if (dx === 0 && dy === 0) return anchors;
  return {
    logoRect: {
      left: anchors.logoRect.left + dx,
      top: anchors.logoRect.top + dy,
      width: anchors.logoRect.width,
      height: anchors.logoRect.height,
    },
    wordmarkRect: {
      left: anchors.wordmarkRect.left + dx,
      top: anchors.wordmarkRect.top + dy,
      width: anchors.wordmarkRect.width,
      height: anchors.wordmarkRect.height,
    },
  };
}

export interface SplashControllerOptions {
  getMainWindow: () => BrowserWindow | null;
  devServerUrl?: string;
}

export class SplashController {
  private splashWindow: BrowserWindow | null = null;
  private mode: SplashMode | null = null;
  private launchActive = false;
  private mainReadySent = false;
  private mainRevealScheduled = false;
  private splashDomReady = false;
  private pendingMainReady: SplashAnchors | null = null;
  private pendingRendererAnchors: SplashAnchors | null = null;
  private pendingAbort = false;
  private mainWindowReadyToShow = false;

  private initAbortTimer: NodeJS.Timeout | null = null;
  private rendererReadyFallbackTimer: NodeJS.Timeout | null = null;
  private handoffSafetyTimer: NodeJS.Timeout | null = null;
  private revealSettleTimer: NodeJS.Timeout | null = null;

  private readonly getMainWindow: () => BrowserWindow | null;
  private readonly devServerUrl?: string;

  constructor(options: SplashControllerOptions) {
    this.getMainWindow = options.getMainWindow;
    this.devServerUrl = options.devServerUrl;
  }

  isLaunchActive(): boolean {
    return this.launchActive;
  }

  isRunning(): boolean {
    return Boolean(this.splashWindow && !this.splashWindow.isDestroyed());
  }

  private clearTimers(): void {
    if (this.initAbortTimer) {
      clearTimeout(this.initAbortTimer);
      this.initAbortTimer = null;
    }
    if (this.rendererReadyFallbackTimer) {
      clearTimeout(this.rendererReadyFallbackTimer);
      this.rendererReadyFallbackTimer = null;
    }
    if (this.handoffSafetyTimer) {
      clearTimeout(this.handoffSafetyTimer);
      this.handoffSafetyTimer = null;
    }
    if (this.revealSettleTimer) {
      clearTimeout(this.revealSettleTimer);
      this.revealSettleTimer = null;
    }
  }

  private createSplashWindow(bounds: Rectangle): BrowserWindow {
    return new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      backgroundColor: '#00000000',
      hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, 'splash-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
  }

  private loadSplashContent(
    win: BrowserWindow,
    theme: ThemeMode,
    mode: SplashMode,
    maximized: boolean
  ): Promise<void> {
    if (this.devServerUrl) {
      const base = this.devServerUrl.replace(/\/$/, '');
      const url = `${base}/splash.html?theme=${encodeURIComponent(theme)}&mode=${encodeURIComponent(mode)}&maximized=${maximized ? '1' : '0'}`;
      return win.loadURL(url);
    }
    const htmlPath = path.join(__dirname, '../dist/splash.html');
    return win.loadFile(htmlPath, {
      query: {
        theme,
        mode,
        maximized: maximized ? '1' : '0',
      },
    });
  }

  private computeAlignedAnchors(rawAnchors: SplashAnchors): SplashAnchors {
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed() || !this.splashWindow || this.splashWindow.isDestroyed()) {
      return rawAnchors;
    }
    const mainContent = mainWin.getContentBounds();
    const splashContent = this.splashWindow.getContentBounds();
    return offsetAnchors(
      rawAnchors,
      mainContent.x - splashContent.x,
      mainContent.y - splashContent.y
    );
  }

  private flushPendingSignals(): void {
    if (!this.splashWindow || this.splashWindow.isDestroyed() || !this.splashDomReady) {
      return;
    }
    if (this.pendingAbort) {
      this.pendingAbort = false;
      this.splashWindow.webContents.send(SPLASH_IPC.ABORT);
      return;
    }
    if (this.pendingMainReady && !this.mainReadySent) {
      const anchors = this.pendingMainReady;
      this.pendingMainReady = null;
      this.deliverMainReadyToSplash(anchors);
    }
  }

  private deliverMainReadyToSplash(anchors: SplashAnchors): void {
    if (!this.splashWindow || this.splashWindow.isDestroyed() || this.mainReadySent) {
      return;
    }
    this.mainReadySent = true;
    const aligned = this.computeAlignedAnchors(anchors);
    this.splashWindow.webContents.send(SPLASH_IPC.MAIN_READY, aligned);
    if (this.handoffSafetyTimer) clearTimeout(this.handoffSafetyTimer);
    this.handoffSafetyTimer = setTimeout(() => {
      console.warn('[Splash] Handoff safety timeout reached; forcing completion.');
      this.completeHandoff();
    }, HANDOFF_SAFETY_TIMEOUT_MS);
  }

  private handleSplashFailure(reason: string): void {
    console.warn(`[Splash] Falling back to direct launch (${reason}).`);
    const wasLaunch = this.mode === 'launch';
    this.clearTimers();
    this.launchActive = false;
    this.mode = null;
    this.mainReadySent = false;
    this.mainRevealScheduled = false;
    this.splashDomReady = false;
    this.pendingMainReady = null;
    this.pendingRendererAnchors = null;
    this.pendingAbort = false;

    if (this.splashWindow && !this.splashWindow.isDestroyed()) {
      this.splashWindow.destroy();
    }
    this.splashWindow = null;

    if (wasLaunch) {
      const mainWin = this.getMainWindow();
      if (mainWin && !mainWin.isDestroyed()) {
        if (this.mainWindowReadyToShow && !mainWin.isVisible()) {
          mainWin.show();
          mainWin.focus();
        }
        mainWin.webContents.send(SPLASH_IPC.DONE);
      }
    }
  }

  async startLaunch(
    bounds: Rectangle,
    theme: ThemeMode,
    whenReadyAtMs: number
  ): Promise<void> {
    this.clearTimers();
    this.launchActive = true;
    this.mode = 'launch';
    this.mainReadySent = false;
    this.mainRevealScheduled = false;
    this.splashDomReady = false;
    this.pendingMainReady = null;
    this.pendingRendererAnchors = null;
    this.pendingAbort = false;
    this.mainWindowReadyToShow = false;

    const win = this.createSplashWindow(bounds);
    this.splashWindow = win;

    const initPayload: SplashInitPayload = {
      theme,
      mode: 'launch',
      maximized: false,
    };

    let failed = false;
    let settled = false;

    const readyPromise = new Promise<void>((resolve) => {
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(readyTimer);
        resolve();
      };

      const readyTimer = setTimeout(() => {
        if (!win.isDestroyed() && !win.isVisible() && !failed) {
          win.show();
          console.log(
            `[Splash] Visible (timeout fallback) in ${Math.round(performance.now() - whenReadyAtMs)}ms`
          );
        }
        finish();
      }, READY_TO_SHOW_TIMEOUT_MS);

      win.once('ready-to-show', () => {
        if (failed || win.isDestroyed()) {
          finish();
          return;
        }
        win.show();
        console.log(
          `[Splash] First-frame visible in ${Math.round(performance.now() - whenReadyAtMs)}ms`
        );
        finish();
      });

      win.webContents.once('did-finish-load', () => {
        if (failed || win.isDestroyed()) return;
        this.splashDomReady = true;
        win.webContents.send(SPLASH_IPC.INIT, initPayload);
        this.flushPendingSignals();
      });

      win.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
        failed = true;
        this.handleSplashFailure(`did-fail-load ${errorCode}: ${errorDescription}`);
        finish();
      });

      win.webContents.once('render-process-gone', (_event, details) => {
        failed = true;
        this.handleSplashFailure(`render-process-gone: ${details.reason}`);
        finish();
      });

      win.on('closed', () => {
        if (this.splashWindow === win) {
          this.splashWindow = null;
        }
      });
    });

    this.loadSplashContent(win, theme, 'launch', false).catch((err) => {
      failed = true;
      this.handleSplashFailure(err instanceof Error ? err.message : String(err));
    });

    await readyPromise;

    if (!failed && this.launchActive) {
      this.initAbortTimer = setTimeout(() => {
        console.warn('[Splash] Initialization exceeded 15s; aborting splash.');
        this.abort();
      }, INIT_ABORT_TIMEOUT_MS);
    }
  }

  onMainWindowReadyToShow(): void {
    this.mainWindowReadyToShow = true;
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed()) return;

    if (!this.launchActive || !this.splashWindow || this.splashWindow.isDestroyed()) {
      if (!mainWin.isVisible()) {
        mainWin.show();
        mainWin.focus();
      }
      return;
    }

    if (this.pendingRendererAnchors) {
      const anchors = this.pendingRendererAnchors;
      this.pendingRendererAnchors = null;
      this.revealMainBehindSplashAndNotify(anchors);
      return;
    }

    if (this.rendererReadyFallbackTimer) {
      clearTimeout(this.rendererReadyFallbackTimer);
    }
    this.rendererReadyFallbackTimer = setTimeout(() => {
      console.warn('[Splash] Renderer did not send app:rendererReady within 4s; using fallback anchors.');
      this.handleRendererReady(FALLBACK_SPLASH_ANCHORS);
    }, RENDERER_READY_FALLBACK_MS);
  }

  handleRendererReady(rawAnchors?: Partial<SplashAnchors> | null): void {
    if (this.mode !== 'launch' || !this.launchActive || this.mainReadySent || this.mainRevealScheduled) {
      return;
    }
    const anchors = normalizeAnchors(rawAnchors);

    // Wait for mainWindow's own first paint (ready-to-show) before calling showInactive(),
    // so Windows never exposes an uncomposited white HWND behind the transparent splash.
    if (!this.mainWindowReadyToShow) {
      this.pendingRendererAnchors = anchors;
      return;
    }

    this.revealMainBehindSplashAndNotify(anchors);
  }

  private revealMainBehindSplashAndNotify(anchors: SplashAnchors): void {
    if (this.mode !== 'launch' || !this.launchActive || this.mainReadySent || this.mainRevealScheduled) {
      return;
    }
    this.mainRevealScheduled = true;

    if (this.initAbortTimer) {
      clearTimeout(this.initAbortTimer);
      this.initAbortTimer = null;
    }
    if (this.rendererReadyFallbackTimer) {
      clearTimeout(this.rendererReadyFallbackTimer);
      this.rendererReadyFallbackTimer = null;
    }

    const mainWin = this.getMainWindow();

    if (!this.splashWindow || this.splashWindow.isDestroyed()) {
      if (mainWin && !mainWin.isDestroyed()) {
        if (!mainWin.isVisible()) mainWin.show();
        mainWin.focus();
        mainWin.webContents.send(SPLASH_IPC.DONE);
      }
      this.launchActive = false;
      this.mode = null;
      this.mainRevealScheduled = false;
      return;
    }

    // Keep Splash strictly above MainWindow while revealing MainWindow underneath.
    // Force a live compositor frame and allow DWM to settle before allowing Splash to crossfade.
    if (mainWin && !mainWin.isDestroyed()) {
      this.splashWindow.setAlwaysOnTop(true, 'screen-saver');
      if (!mainWin.isVisible()) {
        mainWin.showInactive();
      }
      this.splashWindow.moveTop();
      mainWin.webContents.invalidate();
    }

    this.revealSettleTimer = setTimeout(() => {
      this.revealSettleTimer = null;
      if (this.mode !== 'launch' || !this.launchActive) return;
      if (this.splashDomReady) {
        this.deliverMainReadyToSplash(anchors);
      } else {
        this.pendingMainReady = anchors;
      }
    }, DWM_SURFACE_SETTLE_MS);
  }

  async startReplay(theme: ThemeMode, rawAnchors?: Partial<SplashAnchors> | null): Promise<boolean> {
    if (this.isRunning()) {
      return false;
    }
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed()) {
      return false;
    }

    this.clearTimers();
    this.mode = 'replay';
    this.mainReadySent = false;
    this.mainRevealScheduled = false;
    this.splashDomReady = false;
    this.pendingMainReady = null;
    this.pendingRendererAnchors = null;
    this.pendingAbort = false;

    const maximized = mainWin.isMaximized();
    // Use getContentBounds so maximized windows map cleanly to the visible screen area without -8px frame margins.
    const bounds = mainWin.getContentBounds();
    const anchors = normalizeAnchors(rawAnchors);

    const win = this.createSplashWindow(bounds);
    this.splashWindow = win;
    win.setAlwaysOnTop(true, 'screen-saver');

    const initPayload: SplashInitPayload = {
      theme,
      mode: 'replay',
      maximized,
    };

    let failed = false;

    win.once('ready-to-show', () => {
      if (failed || win.isDestroyed()) return;
      win.show();
      win.moveTop();
    });

    win.webContents.once('did-finish-load', () => {
      if (failed || win.isDestroyed()) return;
      this.splashDomReady = true;
      win.webContents.send(SPLASH_IPC.INIT, initPayload);
      this.deliverMainReadyToSplash(anchors);
    });

    win.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      failed = true;
      this.handleSplashFailure(`replay did-fail-load ${errorCode}: ${errorDescription}`);
    });

    win.webContents.once('render-process-gone', (_event, details) => {
      failed = true;
      this.handleSplashFailure(`replay render-process-gone: ${details.reason}`);
    });

    win.on('closed', () => {
      if (this.splashWindow === win) {
        this.splashWindow = null;
      }
    });

    try {
      await this.loadSplashContent(win, theme, 'replay', maximized);
      return !failed;
    } catch (err) {
      failed = true;
      this.handleSplashFailure(err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  abort(): void {
    this.clearTimers();
    const mainWin = this.getMainWindow();

    if (!this.splashWindow || this.splashWindow.isDestroyed()) {
      const wasLaunch = this.mode === 'launch';
      this.launchActive = false;
      this.mode = null;
      if (wasLaunch && mainWin && !mainWin.isDestroyed()) {
        if (!mainWin.isVisible()) mainWin.show();
        mainWin.focus();
        mainWin.webContents.send(SPLASH_IPC.DONE);
      }
      return;
    }

    if (mainWin && !mainWin.isDestroyed() && this.mainWindowReadyToShow && !mainWin.isVisible()) {
      this.splashWindow.setAlwaysOnTop(true, 'screen-saver');
      mainWin.showInactive();
      this.splashWindow.moveTop();
    }

    if (this.splashDomReady) {
      this.splashWindow.webContents.send(SPLASH_IPC.ABORT);
    } else {
      this.pendingAbort = true;
    }

    this.handoffSafetyTimer = setTimeout(() => {
      this.completeHandoff();
    }, ABORT_SAFETY_TIMEOUT_MS);
  }

  completeHandoff(): void {
    const completedMode = this.mode;
    this.clearTimers();
    this.mode = null;
    this.launchActive = false;
    this.mainReadySent = false;
    this.mainRevealScheduled = false;
    this.splashDomReady = false;
    this.pendingMainReady = null;
    this.pendingRendererAnchors = null;
    this.pendingAbort = false;

    const mainWin = this.getMainWindow();
    if (mainWin && !mainWin.isDestroyed()) {
      if (!mainWin.isVisible()) {
        mainWin.show();
      }
      if (completedMode === 'launch') {
        mainWin.webContents.send(SPLASH_IPC.DONE);
      }
      mainWin.focus();
    }

    if (this.splashWindow && !this.splashWindow.isDestroyed()) {
      this.splashWindow.destroy();
    }
    this.splashWindow = null;
  }

  destroy(): void {
    this.clearTimers();
    this.launchActive = false;
    this.mode = null;
    if (this.splashWindow && !this.splashWindow.isDestroyed()) {
      this.splashWindow.destroy();
    }
    this.splashWindow = null;
  }
}
