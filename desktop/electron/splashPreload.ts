import { contextBridge, ipcRenderer } from 'electron';
import {
  SPLASH_IPC,
  type SplashAnchors,
  type SplashInitPayload,
} from '@workingtable/shared';

export interface SplashBridge {
  onInit: (callback: (payload: SplashInitPayload) => void) => () => void;
  onMainReady: (callback: (anchors: SplashAnchors) => void) => () => void;
  onAbort: (callback: () => void) => () => void;
  notifyHandoffComplete: () => void;
}

const splashApi: SplashBridge = {
  onInit: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: SplashInitPayload) => {
      callback(payload);
    };
    ipcRenderer.on(SPLASH_IPC.INIT, handler);
    return () => ipcRenderer.removeListener(SPLASH_IPC.INIT, handler);
  },
  onMainReady: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, anchors: SplashAnchors) => {
      callback(anchors);
    };
    ipcRenderer.on(SPLASH_IPC.MAIN_READY, handler);
    return () => ipcRenderer.removeListener(SPLASH_IPC.MAIN_READY, handler);
  },
  onAbort: (callback) => {
    const handler = () => {
      callback();
    };
    ipcRenderer.on(SPLASH_IPC.ABORT, handler);
    return () => ipcRenderer.removeListener(SPLASH_IPC.ABORT, handler);
  },
  notifyHandoffComplete: () => {
    ipcRenderer.send(SPLASH_IPC.HANDOFF_COMPLETE);
  },
};

contextBridge.exposeInMainWorld('splashBridge', splashApi);
