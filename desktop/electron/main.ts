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
} from 'electron';
import type {
  BackupPayload,
  BilibiliCourseInput,
  CreateTaskInput,
  SyncLogEntry,
  SyncServerState,
  SyncSettings,
  ThemeMode,
  UpdateTaskInput,
} from '@workingtable/shared';
import { fetchBilibiliCoursePreview } from './bilibili/parser.js';
import { WorkingTableDatabase } from './db/database.js';
import { LocalSyncServer } from './sync/syncServer.js';
import { createAppTray, type TrayController } from './tray.js';

let mainWindow: BrowserWindow | null = null;
let db: WorkingTableDatabase | null = null;
let syncServer: LocalSyncServer | null = null;
let trayController: TrayController | null = null;
let isQuitting = false;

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
    overlayColor: '#efe8dc',
    symbolColor: '#5e564b',
  },
  dark: {
    bg: '#262624',
    overlayColor: '#1f1e1d',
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
      height: 31,
    });
  }
}

function createMainWindow(theme: ThemeMode = 'light'): BrowserWindow {
  const palette = WINDOW_CHROME[theme];
  nativeTheme.themeSource = theme;
  const iconCandidates = [
    path.resolve(__dirname, '../assets/app-icon.ico'),
    path.resolve(__dirname, '../assets/app-icon.png'),
    path.resolve(__dirname, '../assets/tray-icon.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 960,
    minHeight: 640,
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
            height: 31,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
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
      await shell.openExternal(parsed.toString());
      return true;
    } catch {
      return false;
    }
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
    const dbFilePath = path.join(app.getPath('userData'), 'workingtable.sqlite');
    db = await WorkingTableDatabase.open(dbFilePath);
    syncServer = new LocalSyncServer(db);

    const settings = db.getSettings();
    if (settings.syncServerEnabled) {
      await syncServer.start();
    }

    registerIpcHandlers();
    mainWindow = createMainWindow(settings.theme);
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
  });

  app.on('window-all-closed', () => {
    // Keep app running in system tray on Windows
  });

  app.on('activate', () => {
    if (!mainWindow) {
      mainWindow = createMainWindow(db?.getSettings().theme ?? 'light');
    } else {
      showAndFocusWindow();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    trayController?.destroy();
    void syncServer?.stop();
    db?.close();
  });
}
