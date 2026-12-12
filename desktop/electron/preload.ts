import { contextBridge, ipcRenderer } from 'electron';
import {
  SPLASH_IPC,
  type BilibiliCourse,
  type BilibiliCourseInput,
  type BilibiliEpisode,
  type ChaoxingAccountStatus,
  type ChaoxingCourseSummary,
  type ChaoxingDesktopSyncProgress,
  type ChaoxingDesktopSyncResult,
  type ChaoxingFetchCoursesResult,
  type ChaoxingLoginTestInput,
  type ChaoxingLoginTestResult,
  type CreateTaskInput,
  type ParsedBilibiliPreview,
  type SaveChaoxingAccountInput,
  type SplashAnchors,
  type SplashConfigState,
  type SplashLaunchState,
  type Subtask,
  type SyncLogEntry,
  type SyncServerState,
  type SyncSettings,
  type Task,
  type UpdateTaskInput,
} from '@workingtable/shared';

export interface WorkingTableBridge {
  getSettings: () => Promise<SyncSettings>;
  updateSettings: (partial: Partial<SyncSettings>) => Promise<SyncSettings>;
  getSyncState: () => Promise<SyncServerState>;
  toggleSyncServer: (enabled: boolean) => Promise<SyncServerState>;
  updateSyncPort: (port: number) => Promise<SyncServerState>;
  regenerateSyncToken: () => Promise<SyncServerState>;
  listSyncLogs: (limit?: number) => Promise<SyncLogEntry[]>;
  listTasks: () => Promise<Task[]>;
  createTask: (input: CreateTaskInput) => Promise<Task>;
  updateTask: (id: string, patch: UpdateTaskInput) => Promise<Task | null>;
  toggleTaskStatus: (id: string) => Promise<Task | null>;
  deleteTask: (id: string) => Promise<boolean>;
  deleteCompletedTasks: () => Promise<{ deletedCount: number }>;
  addSubtask: (taskId: string, title: string) => Promise<Subtask>;
  toggleSubtask: (subtaskId: string) => Promise<Subtask | null>;
  deleteSubtask: (subtaskId: string) => Promise<boolean>;
  listBilibiliCourses: (includeArchived?: boolean) => Promise<BilibiliCourse[]>;
  parseBilibiliUrl: (rawInput: string) => Promise<ParsedBilibiliPreview>;
  importBilibiliCourse: (input: BilibiliCourseInput) => Promise<BilibiliCourse>;
  toggleBilibiliEpisode: (
    episodeId: string,
    completed?: boolean
  ) => Promise<BilibiliEpisode | null>;
  setBilibiliCourseArchived: (courseId: string, archived: boolean) => Promise<boolean>;
  deleteBilibiliCourse: (courseId: string) => Promise<boolean>;
  exportBackup: () => Promise<{ saved: boolean; filePath?: string }>;
  importBackup: () => Promise<{
    imported: boolean;
    tasksImported?: number;
    coursesImported?: number;
    error?: string;
  }>;
  openExternal: (url: string) => Promise<boolean>;
  getChaoxingStatus: () => Promise<ChaoxingAccountStatus>;
  saveChaoxingAccount: (input: SaveChaoxingAccountInput) => Promise<ChaoxingAccountStatus>;
  clearChaoxingCredentials: () => Promise<ChaoxingAccountStatus>;
  testChaoxingLogin: (input?: ChaoxingLoginTestInput) => Promise<ChaoxingLoginTestResult>;
  fetchChaoxingCourses: () => Promise<ChaoxingFetchCoursesResult>;
  saveChaoxingSelectedCourses: (keys: string[]) => Promise<ChaoxingAccountStatus>;
  syncChaoxingNow: (courses?: ChaoxingCourseSummary[]) => Promise<ChaoxingDesktopSyncResult>;
  onChaoxingSyncProgress: (
    callback: (progress: ChaoxingDesktopSyncProgress) => void
  ) => () => void;
  onChaoxingStatusChanged: (
    callback: (status: ChaoxingAccountStatus) => void
  ) => () => void;
  onSyncStateChanged: (callback: (state: SyncServerState) => void) => () => void;
  onSyncLogAdded: (callback: (entry: SyncLogEntry) => void) => () => void;
  onTasksUpdated: (callback: () => void) => () => void;
  onBilibiliUpdated: (callback: () => void) => () => void;
  notifyRendererReady: (anchors: SplashAnchors) => void;
  getSplashLaunchState: () => Promise<SplashLaunchState>;
  onSplashDone: (callback: () => void) => () => void;
  getSplashConfig: () => Promise<SplashConfigState>;
  setSplashEnabled: (enabled: boolean) => Promise<SplashConfigState>;
  replaySplash: (anchors: SplashAnchors) => Promise<{ started: boolean }>;
}

const api: WorkingTableBridge = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  getSyncState: () => ipcRenderer.invoke('sync:getState'),
  toggleSyncServer: (enabled) => ipcRenderer.invoke('sync:toggle', enabled),
  updateSyncPort: (port) => ipcRenderer.invoke('sync:updatePort', port),
  regenerateSyncToken: () => ipcRenderer.invoke('sync:regenerateToken'),
  listSyncLogs: (limit) => ipcRenderer.invoke('sync:listLogs', limit),
  listTasks: () => ipcRenderer.invoke('tasks:list'),
  createTask: (input) => ipcRenderer.invoke('tasks:create', input),
  updateTask: (id, patch) => ipcRenderer.invoke('tasks:update', id, patch),
  toggleTaskStatus: (id) => ipcRenderer.invoke('tasks:toggleStatus', id),
  deleteTask: (id) => ipcRenderer.invoke('tasks:delete', id),
  deleteCompletedTasks: () => ipcRenderer.invoke('tasks:deleteCompleted'),
  addSubtask: (taskId, title) => ipcRenderer.invoke('subtasks:add', taskId, title),
  toggleSubtask: (subtaskId) => ipcRenderer.invoke('subtasks:toggle', subtaskId),
  deleteSubtask: (subtaskId) => ipcRenderer.invoke('subtasks:delete', subtaskId),
  listBilibiliCourses: (includeArchived) =>
    ipcRenderer.invoke('bilibili:list', includeArchived),
  parseBilibiliUrl: (rawInput) => ipcRenderer.invoke('bilibili:parseUrl', rawInput),
  importBilibiliCourse: (input) => ipcRenderer.invoke('bilibili:import', input),
  toggleBilibiliEpisode: (episodeId, completed) =>
    ipcRenderer.invoke('bilibili:toggleEpisode', episodeId, completed),
  setBilibiliCourseArchived: (courseId, archived) =>
    ipcRenderer.invoke('bilibili:setArchived', courseId, archived),
  deleteBilibiliCourse: (courseId) => ipcRenderer.invoke('bilibili:delete', courseId),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  getChaoxingStatus: () => ipcRenderer.invoke('chaoxing:getStatus'),
  saveChaoxingAccount: (input) => ipcRenderer.invoke('chaoxing:saveAccount', input),
  clearChaoxingCredentials: () => ipcRenderer.invoke('chaoxing:clearCredentials'),
  testChaoxingLogin: (input) => ipcRenderer.invoke('chaoxing:testLogin', input),
  fetchChaoxingCourses: () => ipcRenderer.invoke('chaoxing:fetchCourses'),
  saveChaoxingSelectedCourses: (keys) =>
    ipcRenderer.invoke('chaoxing:saveSelectedCourses', keys),
  syncChaoxingNow: (courses) => ipcRenderer.invoke('chaoxing:syncNow', courses),
  onChaoxingSyncProgress: (callback) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: ChaoxingDesktopSyncProgress
    ) => {
      callback(progress);
    };
    ipcRenderer.on('chaoxing:syncProgress', handler);
    return () => ipcRenderer.removeListener('chaoxing:syncProgress', handler);
  },
  onChaoxingStatusChanged: (callback) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      status: ChaoxingAccountStatus
    ) => {
      callback(status);
    };
    ipcRenderer.on('chaoxing:statusChanged', handler);
    return () => ipcRenderer.removeListener('chaoxing:statusChanged', handler);
  },
  onSyncStateChanged: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, state: SyncServerState) => {
      callback(state);
    };
    ipcRenderer.on('sync:stateChanged', handler);
    return () => ipcRenderer.removeListener('sync:stateChanged', handler);
  },
  onSyncLogAdded: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, entry: SyncLogEntry) => {
      callback(entry);
    };
    ipcRenderer.on('sync:logAdded', handler);
    return () => ipcRenderer.removeListener('sync:logAdded', handler);
  },
  onTasksUpdated: (callback) => {
    const handler = () => {
      callback();
    };
    ipcRenderer.on('tasks:updated', handler);
    return () => ipcRenderer.removeListener('tasks:updated', handler);
  },
  onBilibiliUpdated: (callback) => {
    const handler = () => {
      callback();
    };
    ipcRenderer.on('bilibili:updated', handler);
    return () => ipcRenderer.removeListener('bilibili:updated', handler);
  },
  notifyRendererReady: (anchors) => {
    ipcRenderer.send(SPLASH_IPC.RENDERER_READY, anchors);
  },
  getSplashLaunchState: () => ipcRenderer.invoke(SPLASH_IPC.GET_LAUNCH_STATE),
  onSplashDone: (callback) => {
    const handler = () => {
      callback();
    };
    ipcRenderer.on(SPLASH_IPC.DONE, handler);
    return () => ipcRenderer.removeListener(SPLASH_IPC.DONE, handler);
  },
  getSplashConfig: () => ipcRenderer.invoke(SPLASH_IPC.GET_CONFIG),
  setSplashEnabled: (enabled) => ipcRenderer.invoke(SPLASH_IPC.SET_ENABLED, enabled),
  replaySplash: (anchors) => ipcRenderer.invoke(SPLASH_IPC.REPLAY, anchors),
};

contextBridge.exposeInMainWorld('workingTable', api);
