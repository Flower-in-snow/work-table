import { contextBridge, ipcRenderer } from 'electron';
import type {
  BilibiliCourse,
  BilibiliCourseInput,
  BilibiliEpisode,
  CreateTaskInput,
  ParsedBilibiliPreview,
  Subtask,
  SyncLogEntry,
  SyncServerState,
  SyncSettings,
  Task,
  UpdateTaskInput,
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
  onSyncStateChanged: (callback: (state: SyncServerState) => void) => () => void;
  onSyncLogAdded: (callback: (entry: SyncLogEntry) => void) => () => void;
  onTasksUpdated: (callback: () => void) => () => void;
  onBilibiliUpdated: (callback: () => void) => () => void;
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
};

contextBridge.exposeInMainWorld('workingTable', api);
