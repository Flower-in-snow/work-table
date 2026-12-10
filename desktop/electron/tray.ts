import fs from 'node:fs';
import path from 'node:path';
import { Menu, Tray, nativeImage, type BrowserWindow } from 'electron';
import type { SyncServerState } from '@workingtable/shared';
import type { LocalSyncServer } from './sync/syncServer.js';

const FALLBACK_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAABv0lEQVR4nKWTSyhscRzHv+eecZ25dBnKne7lksLOY0VJ2CjJY0fEksUsiIXHQliQnY2FLaVIMcnCo4wSSfLYoTxK8uiMOYRhzszx/R8sRBi+9T3n+3/8Puf3P/WXQO22VOQFDKOesYz+SB7aJclyZ3L38Ia001aZbvj965wMWoRkSNvN5aI4nf6UwtOycHe0D596yhGcAmAwfEoh0X8Q52hH4M6Lg94mzsDzAvDTHgslPokJuD85gvdwlwnmnBSqwJZdACUuEersOLTlOa7wGM+Af7WtCCXg9qnIyiL9+grmX5ZlqDPjiCmpgs99jsu1xdeAxPZ+HA/2wXvwCBCyVzpg6DpORwfwv7EHlvDfOBkZgL28DntdDu74AGDLLeITuFiYMte11QVcrS8hlt0GBdBWXbDlFEKdHoOSkIS/NQ3BAUQHz3oXcOYcgu5R8UOxQtfcCEtJ4wpwvb0JS0QUAt5bWCKjEVNa/TZASGzy0yGRURyB+Qay8gs+j5tvqwkXegWIyMznl7bMDoTERlt+MROPMD9pgoVEB2EpqdBW5jmCJgATDKX0V+T8/mXiG0+QDgB54Gno96TRLhZ3iOv8AD1k29jI9nd6AAAAAElFTkSuQmCC';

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
