import type { WorkingTableBridge } from '../electron/preload.js';
import type { SplashBridge } from '../electron/splashPreload.js';

declare global {
  interface Window {
    workingTable?: WorkingTableBridge;
    splashBridge?: SplashBridge;
  }
}

export {};
