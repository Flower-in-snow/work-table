import type { BilibiliCourse, BilibiliCourseInput } from './bilibili.js';
import type { ExternalTaskInput, Task, TaskSource } from './task.js';

export type AdapterId = 'chaoxing' | 'bilibili' | 'zhihuishu' | 'icourse163';

export type ThemeMode = 'light' | 'dark';

export interface SyncSettings {
  syncServerEnabled: boolean;
  syncServerPort: number;
  syncServerToken: string;
  theme: ThemeMode;
  adapters: Record<AdapterId, boolean>;
  globalShortcut: string;
}

export interface SyncServerState {
  enabled: boolean;
  running: boolean;
  host: '127.0.0.1';
  port: number;
  token: string;
  lastError: string | null;
  lastSyncAt: string | null;
}

export type SyncLogEventType =
  | 'health'
  | 'ping'
  | 'tasks_upsert'
  | 'bilibili_progress'
  | 'bilibili_course_import';

export interface SyncLogEntry {
  id: string;
  source: string;
  eventType: SyncLogEventType;
  itemCount: number;
  summary: string;
  createdAt: string;
}

export interface HealthResponse {
  ok: true;
  app: 'workingtable';
  version: string;
  timestamp: string;
}

export interface PingPayload {
  source?: string;
  message?: string;
}

export interface PingResponse {
  ok: true;
  receivedAt: string;
}

export interface TaskUpsertPayload {
  source: TaskSource;
  items: ExternalTaskInput[];
}

export interface TaskUpsertResponse {
  ok: true;
  inserted: number;
  updated: number;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  settings: SyncSettings;
  tasks: Task[];
  bilibiliCourses: BilibiliCourse[];
  syncLogs: SyncLogEntry[];
}

export interface BilibiliImportByUrlPayload {
  url?: string;
  course?: BilibiliCourseInput;
  preferCollection?: boolean;
}

export interface BilibiliImportResponse {
  ok: true;
  course: BilibiliCourse;
}

export interface ChaoxingCourseSummary {
  courseId: string;
  clazzId: string;
  cpi: string;
  courseName: string;
  teacherName: string;
  openTime: string;
  courseUrl: string;
}
