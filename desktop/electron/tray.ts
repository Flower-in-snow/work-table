import fs from 'node:fs';
import path from 'node:path';
import { Menu, Tray, nativeImage, type BrowserWindow } from 'electron';
import type { SyncServerState } from '@workingtable/shared';
import type { LocalSyncServer } from './sync/syncServer.js';

const FALLBACK_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWUlEQVR42mNgoDZgZGBg+M9ABWDCIw8X/w+iGSk1hJEaBrA0MDD8x6uGYQADwyi4GgYGBvz8f7jUYGIQ4x+G4Q8M/xlo4A+oYQADwyi4GgYGBgwMDAAD/xJ5R9V4yAAAAABJRU5ErkJggg==';

function loadTrayIcon() {
  const candidates = [
    path.resolve(__dirname, '../assets/tray-icon.png'),
    path.resolve(process.cwd(), 'assets/tray-icon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        return img.resize({ width: 16, height: 16 });
      }
    }
  }
  return nativeImage.createFromDataURL(FALLBACK_PNG_DATA_URL);
}

export interface TrayController {
  updateMenu: (state: SyncServerState) => void;
  destroy: () => void;
}

export function createAppTray(options: {
  getMainWindow: () => BrowserWindow | null;
  toggleWindow: () => void;
  syncServer: LocalSyncServer;
  onQuit: () => void;
}): TrayController {
  const tray = new Tray(loadTrayIcon());
  tray.setToolTip('WorkingTable 工作面板');

  tray.on('click', () => {
    options.toggleWindow();
  });

  const updateMenu = (state: SyncServerState) => {
    const label = state.running
      ? `本地同步服务 (${state.host}:${state.port}) - 运行中`
      : `本地同步服务 (${state.host}:${state.port}) - 已关闭`;

    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示 / 隐藏主面板',
        click: () => {
          const win = options.getMainWindow();
          if (!win) return;
          if (win.isVisible()) {
            win.hide();
          } else {
            if (win.isMinimized()) win.restore();
            win.show();
            win.focus();
          }
        },
      },
      { type: 'separator' },
      {
        label,
        type: 'checkbox',
        checked: state.enabled,
        click: () => {
          void options.syncServer.setEnabled(!state.enabled);
        },
      },
      { type: 'separator' },
      {
        label: '退出 WorkingTable',
        click: () => {
          options.onQuit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
  };

  updateMenu(options.syncServer.getState());

  return {
    updateMenu,
    destroy: () => {
      tray.destroy();
    },
  };
}
