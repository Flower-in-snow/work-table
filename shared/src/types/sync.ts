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
  | 'bilibili_course_import'
  | 'chaoxing_auto_login';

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
  removed?: number;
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

export interface ChaoxingAccountStatus {
  hasCredentials: boolean;
  maskedPhone: string | null;
  autoLoginEnabled: boolean;
  autoSyncOnLaunch: boolean;
  credentialVersion: number;
  selectedCourseKeys: string[];
  savedCourses: ChaoxingCourseSummary[];
  lastLoginTestAt: string | null;
  lastDesktopSyncAt: string | null;
  safeStorageAvailable: boolean;
}

export interface SaveChaoxingAccountInput {
  phone?: string;
  password?: string;
  autoLoginEnabled?: boolean;
  autoSyncOnLaunch?: boolean;
}

export interface ChaoxingLoginTestInput {
  phone?: string;
  password?: string;
}

export interface ChaoxingLoginTestResult {
  ok: boolean;
  message: string;
  needsCaptcha?: boolean;
}

export interface ChaoxingAutoLoginPayloadRequest {
  transferKey?: string;
  currentUrl?: string;
  referUrl?: string;
}

export interface ChaoxingAutoLoginPayloadResponse {
  ok: true;
  enabled: boolean;
  hasCredentials: boolean;
  credentialVersion: number;
  fid: string;
  unameEncrypted?: string;
  passwordEncrypted?: string;
  targetUrl?: string | null;
  fromWorkingTableJump?: boolean;
  reason?: string;
}

export interface ChaoxingAutoLoginReportPayload {
  success: boolean;
  reason?: string;
  targetUrl?: string;
}

export interface ChaoxingFetchCoursesResult {
  ok: boolean;
  courses: ChaoxingCourseSummary[];
  selectedCourseKeys: string[];
  message?: string;
}

export type ChaoxingCourseSyncErrorCode =
  | 'expired'
  | 'rate_limited'
  | 'invalid_page'
  | 'no_work_module'
  | 'http_error'
  | 'network';

export interface ChaoxingCourseSyncItemResult {
  courseKey: string;
  courseName: string;
  count: number;
  error?: string;
  errorCode?: ChaoxingCourseSyncErrorCode;
}

export interface ChaoxingDesktopSyncProgress {
  phase: 'logging_in' | 'fetching_courses' | 'fetching_works' | 'done';
  current: number;
  total: number;
  courseName?: string;
  message?: string;
}

export interface ChaoxingDesktopSyncResult {
  ok: boolean;
  message: string;
  needsCredentials?: boolean;
  needsCourseSelection?: boolean;
  rateLimited?: boolean;
  failedCount?: number;
  totalFetched: number;
  inserted: number;
  updated: number;
  courseResults: ChaoxingCourseSyncItemResult[];
}
