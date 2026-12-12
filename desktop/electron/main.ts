import fs from 'node:fs';
import path from 'node:path';
import {
  BrowserWindow,
  app,
  dialog,
  globalShortcut,
  ipcMain,
  nativeTheme,
  shell,
  type Rectangle,
} from 'electron';
import {
  SPLASH_IPC,
  getChaoxingCourseKey,
  isSafeChaoxingUrl,
  type BackupPayload,
  type BilibiliCourseInput,
  type ChaoxingAccountStatus,
  type ChaoxingCourseSummary,
  type ChaoxingDesktopSyncProgress,
  type ChaoxingDesktopSyncResult,
  type ChaoxingFetchCoursesResult,
  type ChaoxingLoginTestInput,
  type CreateTaskInput,
  type SaveChaoxingAccountInput,
  type SplashAnchors,
  type SyncLogEntry,
  type SyncServerState,
  type SyncSettings,
  type ThemeMode,
  type UpdateTaskInput,
} from '@workingtable/shared';
import { fetchBilibiliCoursePreview } from './bilibili/parser.js';
import { ChaoxingDesktopClient } from './chaoxing/client.js';
import { createElectronSafeStorageCipher } from './chaoxing/electronCipher.js';
import { ChaoxingAccountVault } from './chaoxing/vault.js';
import { WorkingTableDatabase } from './db/database.js';
import {
  readSplashConfig,
  resolveSplashTheme,
  writeSplashConfigAtomic,
} from './splashConfig.js';
import {
  SplashController,
  computeInitialWindowBounds,
} from './splashController.js';
import { LocalSyncServer } from './sync/syncServer.js';
import { createAppTray, type TrayController } from './tray.js';

let mainWindow: BrowserWindow | null = null;
let db: WorkingTableDatabase | null = null;
let chaoxingVault: ChaoxingAccountVault | null = null;
let chaoxingClient: ChaoxingDesktopClient | null = null;
let chaoxingSyncInFlight = false;
let startupSyncTimer: ReturnType<typeof setTimeout> | null = null;
let syncServer: LocalSyncServer | null = null;
let trayController: TrayController | null = null;
let splashController: SplashController | null = null;
let isQuitting = false;

// Prevent Windows Native Window Occlusion from suspending/evicting mainWindow's
// compositor surface while the full-bounds Splash window sits directly above it.
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
}

function getSplashConfigPath(): string {
  return path.join(app.getPath('userData'), 'splash.json');
}

function showAndFocusWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindowVisibility(): void {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showAndFocusWindow();
  }
}

const WINDOW_CHROME: Record<
  ThemeMode,
  { bg: string; overlayColor: string; symbolColor: string }
> = {
  light: {
    bg: '#f5f0e8',
    overlayColor: 'rgba(245, 240, 232, 0)',
    symbolColor: '#5e564b',
  },
  dark: {
    bg: '#262624',
    overlayColor: 'rgba(38, 38, 36, 0)',
    symbolColor: '#c9c2b6',
  },
};

function applyWindowTheme(win: BrowserWindow | null, theme: ThemeMode): void {
  const palette = WINDOW_CHROME[theme];
  nativeTheme.themeSource = theme;
  if (!win || win.isDestroyed()) return;
  win.setBackgroundColor(palette.bg);
  if (process.platform === 'win32' || process.platform === 'linux') {
    win.setTitleBarOverlay({
      color: palette.overlayColor,
      symbolColor: palette.symbolColor,
      height: 32,
    });
  }
}

function createMainWindow(
  theme: ThemeMode = 'light',
  bounds?: Rectangle,
  showOnReady = true
): BrowserWindow {
  const palette = WINDOW_CHROME[theme];
  nativeTheme.themeSource = theme;
  const iconCandidates = [
    path.resolve(__dirname, '../assets/app-icon.ico'),
    path.resolve(__dirname, '../assets/app-icon.png'),
    path.resolve(__dirname, '../assets/tray-icon.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));
  const win = new BrowserWindow({
    ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    width: bounds?.width ?? 1200,
    height: bounds?.height ?? 780,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'WorkingTable 工作面板',
    icon: iconPath,
    backgroundColor: palette.bg,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    ...(process.platform === 'win32' || process.platform === 'linux'
      ? {
          titleBarOverlay: {
            color: palette.overlayColor,
            symbolColor: palette.symbolColor,
            height: 32,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  if (showOnReady) {
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show();
      }
    });
  } else {
    win.once('ready-to-show', () => {
      splashController?.onMainWindowReadyToShow();
    });
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const url = new URL(devUrl);
    url.searchParams.set('theme', theme);
    void win.loadURL(url.toString());
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'), {
      query: { theme },
    });
  }

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  return win;
}

function registerShortcut(shortcut: string): void {
  globalShortcut.unregisterAll();
  if (!shortcut) return;
  try {
    globalShortcut.register(shortcut, () => {
      toggleWindowVisibility();
    });
  } catch {
    // Ignore invalid or conflicting OS shortcut registration
  }
}

function emitChaoxingStatus(): void {
  if (!chaoxingVault) return;
  mainWindow?.webContents.send('chaoxing:statusChanged', chaoxingVault.getStatus());
}

async function runChaoxingDesktopSync(
  overrideCourses?: ChaoxingCourseSummary[],
  trigger: 'manual' | 'startup' = 'manual'
): Promise<ChaoxingDesktopSyncResult> {
  if (!db || !chaoxingVault || !chaoxingClient) {
    return {
      ok: false,
      message: '桌面端服务尚未初始化完成',
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      courseResults: [],
    };
  }

  if (chaoxingSyncInFlight) {
    return {
      ok: false,
      message: '学习通同步正在进行中，请稍候...',
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      courseResults: [],
    };
  }

  const settings = db.getSettings();
  if (!settings.adapters.chaoxing) {
    return {
      ok: false,
      message: '学习通同步适配器已在「同步与设置」中关闭',
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      courseResults: [],
    };
  }

  const creds = chaoxingVault.getDecryptedCredentials();
  if (!creds) {
    return {
      ok: false,
      needsCredentials: true,
      message: '请先在「同步与设置」中保存学习通手机号与密码',
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      courseResults: [],
    };
  }

  chaoxingSyncInFlight = true;
  const emitProgress = (progress: ChaoxingDesktopSyncProgress) => {
    mainWindow?.webContents.send('chaoxing:syncProgress', progress);
  };

  try {
    let targetCourses: ChaoxingCourseSummary[] = [];
    if (Array.isArray(overrideCourses) && overrideCourses.length > 0) {
      targetCourses = overrideCourses;
      chaoxingVault.saveSelectedCourseKeys(targetCourses.map(getChaoxingCourseKey));
    } else {
      const status = chaoxingVault.getStatus();
      if (status.selectedCourseKeys.length === 0) {
        return {
          ok: false,
          needsCourseSelection: true,
          message: '请先选择需要同步的学习通课程',
          totalFetched: 0,
          inserted: 0,
          updated: 0,
          courseResults: [],
        };
      }

      const selectedSet = new Set(status.selectedCourseKeys);
      let cached = status.savedCourses;
      targetCourses = cached.filter((c) => selectedSet.has(getChaoxingCourseKey(c)));

      if (targetCourses.length < selectedSet.size) {
        emitProgress({
          phase: 'fetching_courses',
          current: 0,
          total: 0,
          message: '正在刷新学习通课程列表...',
        });
        cached = await chaoxingClient.fetchCourses(creds);
        if (cached.length > 0) {
          chaoxingVault.saveCoursesCache(cached);
          targetCourses = cached.filter((c) => selectedSet.has(getChaoxingCourseKey(c)));
        }
      }

      if (targetCourses.length === 0) {
        return {
          ok: false,
          needsCourseSelection: true,
          message: '未匹配到已选课程，请重新勾选课程列表',
          totalFetched: 0,
          inserted: 0,
          updated: 0,
          courseResults: [],
        };
      }
    }

    const synced = await chaoxingClient.syncCourses(targetCourses, creds, emitProgress);
    let inserted = 0;
    let updated = 0;
    let removed = 0;

    if (synced.items.length > 0) {
      const upsert = db.upsertExternalTasks('chaoxing', synced.items);
      inserted = upsert.inserted;
      updated = upsert.updated;
      removed = upsert.removed;
      if (inserted > 0 || updated > 0 || removed > 0) {
        mainWindow?.webContents.send('tasks:updated');
      }
    }

    const failedCourses = synced.courseResults.filter((r) => Boolean(r.error));
    const rateLimited = Boolean(
      synced.abortedByRateLimit || failedCourses.some((r) => r.errorCode === 'rate_limited')
    );
    const primaryError =
      synced.rateLimitMessage ?? failedCourses[0]?.error ?? '无法拉取课程作业';
    const triggerPrefix = trigger === 'startup' ? '启动自动同步' : '桌面端一键同步';
    const removedPart = removed > 0 ? `，清理 ${removed} 条已过期` : '';
    const activeCount = synced.items.filter((i) => !i.expired).length;

    let summary: string;
    if (synced.items.length > 0) {
      const base = `${triggerPrefix} ${targetCourses.length} 门课程，有效作业 ${activeCount} 条（新增 ${inserted}，更新 ${updated}${removedPart}）`;
      if (rateLimited) {
        summary = `${base}；中途触发学习通风控（${failedCourses.length}/${targetCourses.length} 门未完成），已提前中止`;
      } else if (failedCourses.length > 0) {
        summary = `${base}；另有 ${failedCourses.length} 门课程拉取异常（${primaryError}）`;
      } else {
        summary = base;
      }
    } else if (rateLimited) {
      summary = `${triggerPrefix}已中止（${failedCourses.length}/${targetCourses.length} 门受影响）：${primaryError}`;
    } else if (failedCourses.length === targetCourses.length) {
      summary = `${triggerPrefix}失败：${primaryError}`;
    } else if (failedCourses.length > 0) {
      summary = `${triggerPrefix}部分失败（${failedCourses.length}/${targetCourses.length} 门异常，未获取到作业）：${primaryError}`;
    } else {
      summary = `${triggerPrefix} ${targetCourses.length} 门课程完成，暂无作业`;
    }

    const log = db.addSyncLog({
      source: 'chaoxing',
      eventType: 'tasks_upsert',
      itemCount: synced.items.length,
      summary,
    });
    mainWindow?.webContents.send('sync:logAdded', log);

    chaoxingVault.markDesktopSyncCompleted();
    emitChaoxingStatus();

    const hasBlockingFailure =
      rateLimited ||
      (targetCourses.length > 0 && failedCourses.length === targetCourses.length) ||
      (synced.items.length === 0 && failedCourses.length > 0);
    return {
      ok: !hasBlockingFailure,
      message: summary,
      ...(rateLimited ? { rateLimited: true } : {}),
      ...(failedCourses.length > 0 ? { failedCount: failedCourses.length } : {}),
      totalFetched: synced.items.length,
      inserted,
      updated,
      courseResults: synced.courseResults,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '学习通同步失败';
    const log = db.addSyncLog({
      source: 'chaoxing',
      eventType: 'tasks_upsert',
      itemCount: 0,
      summary: `${trigger === 'startup' ? '启动自动同步' : '桌面端同步'}失败：${errMsg}`,
    });
    mainWindow?.webContents.send('sync:logAdded', log);
    return {
      ok: false,
      message: errMsg,
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      courseResults: [],
    };
  } finally {
    chaoxingSyncInFlight = false;
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => {
    if (!db) throw new Error('Database not ready');
    return db.getSettings();
  });

  ipcMain.handle('settings:update', (_event, partial: Partial<SyncSettings>) => {
    if (!db) throw new Error('Database not ready');
    const updated = db.updateSettings(partial);
    if (partial.globalShortcut !== undefined) {
      registerShortcut(updated.globalShortcut);
    }
    if (partial.theme !== undefined) {
      applyWindowTheme(mainWindow, updated.theme);
      writeSplashConfigAtomic(getSplashConfigPath(), { theme: updated.theme });
    }
    return updated;
  });

  ipcMain.handle('sync:getState', () => {
    if (!syncServer) throw new Error('Sync server not ready');
    return syncServer.getState();
  });

  ipcMain.handle('sync:toggle', (_event, enabled: boolean) => {
    if (!syncServer) throw new Error('Sync server not ready');
    return syncServer.setEnabled(Boolean(enabled));
  });

  ipcMain.handle('sync:updatePort', (_event, port: number) => {
    if (!syncServer) throw new Error('Sync server not ready');
    return syncServer.updatePort(Number(port));
  });

  ipcMain.handle('sync:regenerateToken', () => {
    if (!syncServer) throw new Error('Sync server not ready');
    return syncServer.refreshToken();
  });

  ipcMain.handle('sync:listLogs', (_event, limit?: number) => {
    if (!db) throw new Error('Database not ready');
    return db.listSyncLogs(limit ?? 50);
  });

  ipcMain.handle('tasks:list', () => {
    if (!db) throw new Error('Database not ready');
    return db.listTasks();
  });

  ipcMain.handle('tasks:create', (_event, input: CreateTaskInput) => {
    if (!db) throw new Error('Database not ready');
    return db.createTask(input);
  });

  ipcMain.handle('tasks:update', (_event, id: string, patch: UpdateTaskInput) => {
    if (!db) throw new Error('Database not ready');
    return db.updateTask(id, patch);
  });

  ipcMain.handle('tasks:toggleStatus', (_event, id: string) => {
    if (!db) throw new Error('Database not ready');
    return db.toggleTaskStatus(id);
  });

  ipcMain.handle('tasks:delete', (_event, id: string) => {
    if (!db) throw new Error('Database not ready');
    return db.deleteTask(id);
  });

  ipcMain.handle('tasks:deleteCompleted', () => {
    if (!db) throw new Error('Database not ready');
    return db.deleteCompletedTasks();
  });

  ipcMain.handle('subtasks:add', (_event, taskId: string, title: string) => {
    if (!db) throw new Error('Database not ready');
    return db.addSubtask(taskId, title);
  });

  ipcMain.handle('subtasks:toggle', (_event, subtaskId: string) => {
    if (!db) throw new Error('Database not ready');
    return db.toggleSubtask(subtaskId);
  });

  ipcMain.handle('subtasks:delete', (_event, subtaskId: string) => {
    if (!db) throw new Error('Database not ready');
    return db.deleteSubtask(subtaskId);
  });

  ipcMain.handle('bilibili:list', (_event, includeArchived = false) => {
    if (!db) throw new Error('Database not ready');
    return db.listBilibiliCourses(Boolean(includeArchived));
  });

  ipcMain.handle('bilibili:parseUrl', async (_event, rawInput: string) => {
    return fetchBilibiliCoursePreview(rawInput);
  });

  ipcMain.handle('bilibili:import', (_event, courseInput: BilibiliCourseInput) => {
    if (!db) throw new Error('Database not ready');
    return db.upsertBilibiliCourse(courseInput);
  });

  ipcMain.handle('bilibili:toggleEpisode', (_event, episodeId: string, completed?: boolean) => {
    if (!db) throw new Error('Database not ready');
    return db.toggleBilibiliEpisodeCompleted(episodeId, completed);
  });

  ipcMain.handle('bilibili:setArchived', (_event, courseId: string, archived: boolean) => {
    if (!db) throw new Error('Database not ready');
    return db.setBilibiliCourseArchived(courseId, Boolean(archived));
  });

  ipcMain.handle('bilibili:delete', (_event, courseId: string) => {
    if (!db) throw new Error('Database not ready');
    return db.deleteBilibiliCourse(courseId);
  });

  ipcMain.handle('backup:export', async () => {
    if (!db) throw new Error('Database not ready');
    const defaultName = `workingtable-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const dialogOptions: Electron.SaveDialogOptions = {
      title: '导出 WorkingTable 本地数据备份',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
    };
    const result = mainWindow
      ? await dialog.showSaveDialog(mainWindow, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions);
    if (result.canceled || !result.filePath) {
      return { saved: false };
    }
    const payload = db.exportBackup();
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { saved: true, filePath: result.filePath };
  });

  ipcMain.handle('backup:import', async () => {
    if (!db) throw new Error('Database not ready');
    const dialogOptions: Electron.OpenDialogOptions = {
      title: '导入 WorkingTable 本地数据备份',
      properties: ['openFile'],
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || result.filePaths.length === 0) {
      return { imported: false };
    }
    try {
      const raw = fs.readFileSync(result.filePaths[0], 'utf8');
      const parsed = JSON.parse(raw) as Partial<BackupPayload>;
      const counts = db.importBackup(parsed);
      mainWindow?.webContents.send('tasks:updated');
      mainWindow?.webContents.send('bilibili:updated');
      return { imported: true, ...counts };
    } catch (err) {
      return {
        imported: false,
        error: err instanceof Error ? err.message : '备份文件解析失败',
      };
    }
  });

  ipcMain.handle('shell:openExternal', async (_event, targetUrl: string) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return false;
      }
      const normalized = parsed.toString();
      if (isSafeChaoxingUrl(normalized)) {
        syncServer?.recordChaoxingJump(normalized);
      }
      await shell.openExternal(normalized);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('chaoxing:getStatus', (): ChaoxingAccountStatus => {
    if (!chaoxingVault) throw new Error('Chaoxing vault not ready');
    return chaoxingVault.getStatus();
  });

  ipcMain.handle(
    'chaoxing:saveAccount',
    (_event, input: SaveChaoxingAccountInput): ChaoxingAccountStatus => {
      if (!chaoxingVault || !chaoxingClient) throw new Error('Chaoxing vault not ready');
      const updated = chaoxingVault.saveAccount(input);
      if (input.phone !== undefined || input.password !== undefined) {
        chaoxingClient.clearSession();
      }
      emitChaoxingStatus();
      return updated;
    }
  );

  ipcMain.handle('chaoxing:clearCredentials', (): ChaoxingAccountStatus => {
    if (!chaoxingVault || !chaoxingClient) throw new Error('Chaoxing vault not ready');
    chaoxingClient.clearSession();
    const updated = chaoxingVault.clearCredentials();
    emitChaoxingStatus();
    return updated;
  });

  ipcMain.handle('chaoxing:testLogin', async (_event, input?: ChaoxingLoginTestInput) => {
    if (!chaoxingVault || !chaoxingClient) throw new Error('Chaoxing client not ready');
    const saved = chaoxingVault.getDecryptedCredentials();
    const phone = input?.phone?.trim() || saved?.phone || '';
    const password =
      typeof input?.password === 'string' && input.password.length > 0
        ? input.password
        : saved?.password || '';

    if (!phone || !password) {
      return { ok: false, message: '请输入学习通手机号和密码后再测试登录' };
    }

    const result = await chaoxingClient.login({ phone, password }, { resetJar: true });
    if (result.ok && chaoxingVault.getStatus().hasCredentials) {
      chaoxingVault.markLoginTestSuccess();
      emitChaoxingStatus();
    }
    return result;
  });

  ipcMain.handle('chaoxing:fetchCourses', async (): Promise<ChaoxingFetchCoursesResult> => {
    if (!chaoxingVault || !chaoxingClient) throw new Error('Chaoxing client not ready');
    const creds = chaoxingVault.getDecryptedCredentials();
    if (!creds) {
      return {
        ok: false,
        courses: [],
        selectedCourseKeys: chaoxingVault.getStatus().selectedCourseKeys,
        message: '请先在「同步与设置」保存学习通账号密码',
      };
    }
    try {
      const courses = await chaoxingClient.fetchCourses(creds);
      const updated = chaoxingVault.saveCoursesCache(courses);
      emitChaoxingStatus();
      return {
        ok: true,
        courses,
        selectedCourseKeys: updated.selectedCourseKeys,
        message: courses.length === 0 ? '未获取到课程列表，请稍后重试或确认账号下有在修课程' : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        courses: chaoxingVault.getStatus().savedCourses,
        selectedCourseKeys: chaoxingVault.getStatus().selectedCourseKeys,
        message: err instanceof Error ? err.message : '获取学习通课程列表失败',
      };
    }
  });

  ipcMain.handle(
    'chaoxing:saveSelectedCourses',
    (_event, keys: string[]): ChaoxingAccountStatus => {
      if (!chaoxingVault) throw new Error('Chaoxing vault not ready');
      const updated = chaoxingVault.saveSelectedCourseKeys(keys);
      emitChaoxingStatus();
      return updated;
    }
  );

  ipcMain.handle(
    'chaoxing:syncNow',
    async (_event, courses?: ChaoxingCourseSummary[]): Promise<ChaoxingDesktopSyncResult> => {
      return runChaoxingDesktopSync(courses, 'manual');
    }
  );
}

function registerSplashIpcHandlers(): void {
  ipcMain.handle(SPLASH_IPC.GET_LAUNCH_STATE, () => ({
    active: Boolean(splashController?.isLaunchActive()),
  }));

  ipcMain.handle(SPLASH_IPC.GET_CONFIG, () => {
    const cfg = readSplashConfig(getSplashConfigPath());
    return { enabled: cfg.enabled };
  });

  ipcMain.handle(SPLASH_IPC.SET_ENABLED, (_event, enabled: boolean) => {
    const next = writeSplashConfigAtomic(getSplashConfigPath(), {
      enabled: Boolean(enabled),
    });
    return { enabled: next.enabled };
  });

  ipcMain.handle(SPLASH_IPC.REPLAY, async (_event, anchors: SplashAnchors) => {
    if (!splashController) return { started: false };
    const cfg = readSplashConfig(getSplashConfigPath());
    const theme =
      db?.getSettings().theme ??
      resolveSplashTheme(cfg.theme, nativeTheme.shouldUseDarkColors);
    const started = await splashController.startReplay(theme, anchors);
    return { started };
  });

  ipcMain.on(SPLASH_IPC.RENDERER_READY, (_event, anchors: SplashAnchors) => {
    splashController?.handleRendererReady(anchors);
  });

  ipcMain.on(SPLASH_IPC.HANDOFF_COMPLETE, () => {
    splashController?.completeHandoff();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow();
  });

  void app.whenReady().then(async () => {
    const whenReadyAt = performance.now();
    const initialBounds = computeInitialWindowBounds();
    const splashConfigPath = getSplashConfigPath();
    const splashConfig = readSplashConfig(splashConfigPath);

    splashController = new SplashController({
      getMainWindow: () => mainWindow,
      devServerUrl: process.env.VITE_DEV_SERVER_URL,
    });
    registerSplashIpcHandlers();

    if (splashConfig.enabled) {
      const splashTheme = resolveSplashTheme(
        splashConfig.theme,
        nativeTheme.shouldUseDarkColors
      );
      await splashController.startLaunch(initialBounds, splashTheme, whenReadyAt);
    }

    try {
      const dbFilePath = path.join(app.getPath('userData'), 'workingtable.sqlite');
      db = await WorkingTableDatabase.open(dbFilePath);
      chaoxingVault = new ChaoxingAccountVault(db, createElectronSafeStorageCipher());
      chaoxingClient = new ChaoxingDesktopClient();
      syncServer = new LocalSyncServer(db, {
        chaoxingAuthProvider: chaoxingVault,
      });

      const settings = db.getSettings();
      if (settings.theme !== splashConfig.theme) {
        writeSplashConfigAtomic(splashConfigPath, { theme: settings.theme });
      }

      if (settings.syncServerEnabled) {
        await syncServer.start();
      }

      registerIpcHandlers();
      const useSplash = Boolean(splashController?.isLaunchActive());
      mainWindow = createMainWindow(settings.theme, initialBounds, !useSplash);
      registerShortcut(settings.globalShortcut);

      trayController = createAppTray({
        getMainWindow: () => mainWindow,
        toggleWindow: toggleWindowVisibility,
        syncServer,
        onQuit: () => {
          isQuitting = true;
          app.quit();
        },
      });

      syncServer.on('state-changed', (state: SyncServerState) => {
        trayController?.updateMenu(state);
        mainWindow?.webContents.send('sync:stateChanged', state);
      });

      syncServer.on('sync-log', (entry: SyncLogEntry) => {
        mainWindow?.webContents.send('sync:logAdded', entry);
      });

      syncServer.on('tasks-updated', () => {
        mainWindow?.webContents.send('tasks:updated');
      });

      syncServer.on('bilibili-updated', () => {
        mainWindow?.webContents.send('bilibili:updated');
      });

      const cxStatus = chaoxingVault.getStatus();
      if (
        cxStatus.autoSyncOnLaunch &&
        cxStatus.hasCredentials &&
        cxStatus.selectedCourseKeys.length > 0 &&
        settings.adapters.chaoxing
      ) {
        startupSyncTimer = setTimeout(() => {
          startupSyncTimer = null;
          if (!isQuitting) {
            void runChaoxingDesktopSync(undefined, 'startup');
          }
        }, 2500);
      }
    } catch (err) {
      splashController?.abort();
      console.error('[WorkingTable] Initialization failed:', err);
      dialog.showErrorBox(
        'WorkingTable 启动失败',
        err instanceof Error ? err.message : String(err)
      );
    }
  });

  app.on('window-all-closed', () => {
    // Keep app running in system tray on Windows
  });

  app.on('activate', () => {
    if (!mainWindow) {
      mainWindow = createMainWindow(
        db?.getSettings().theme ?? 'light',
        computeInitialWindowBounds(),
        true
      );
    } else {
      showAndFocusWindow();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (startupSyncTimer) {
      clearTimeout(startupSyncTimer);
      startupSyncTimer = null;
    }
    splashController?.destroy();
    globalShortcut.unregisterAll();
    trayController?.destroy();
    void syncServer?.stop();
    db?.close();
  });
}
