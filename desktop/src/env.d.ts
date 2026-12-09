import type { WorkingTableBridge } from '../electron/preload.js';

declare global {
  interface Window {
    workingTable?: WorkingTableBridge;
  }
}

export {};
