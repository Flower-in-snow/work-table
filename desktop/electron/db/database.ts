import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  APP_VERSION,
  BILIBILI_AUTO_COMPLETE_RATIO,
  computePriorityFromDueAt,
  DEFAULT_GLOBAL_SHORTCUT,
  DEFAULT_SYNC_PORT,
  type AdapterId,
  type BackupPayload,
  type BilibiliCourse,
  type BilibiliCourseInput,
  type BilibiliCourseType,
  type BilibiliEpisode,
  type BilibiliProgressPayload,
  type CreateTaskInput,
  type ExternalTaskInput,
  type Subtask,
  type SyncLogEntry,
  type SyncLogEventType,
  type SyncSettings,
  type Task,
  type TaskPriority,
  type TaskSource,
  type TaskStatus,
  type ThemeMode,
  type UpdateTaskInput,
} from '@workingtable/shared';

function resolveSqlWasmPath(): string {
  const req =
    typeof require === 'function'
      ? require
      : createRequire(pathToFileURL(path.join(process.cwd(), 'package.json')).href);
  return req.resolve('sql.js/dist/sql-wasm.wasm');
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: () => resolveSqlWasmPath(),
    });
  }
  return sqlJsPromise;
}

const DEFAULT_ADAPTERS: Record<AdapterId, boolean> = {
  chaoxing: true,
  bilibili: true,
  zhihuishu: false,
  icourse163: false,
};

const GENERIC_COURSE_NAMES = new Set([
  '',
  '作业列表',
  '学习通当前课程',
  '作业',
  '课程作业',
  '学习通',
]);

function isGenericCourseName(name: string | null | undefined): boolean {
  return GENERIC_COURSE_NAMES.has((name ?? '').trim());
}

export class WorkingTableDatabase {
  private readonly db: Database;
  private readonly filePath?: string;

  private constructor(db: Database, filePath?: string) {
    this.db = db;
    this.filePath = filePath;
  }

  static async open(filePath?: string): Promise<WorkingTableDatabase> {
    const SQL = await getSqlJs();
    let db: Database;
    if (filePath && fs.existsSync(filePath)) {
      const bytes = fs.readFileSync(filePath);
      db = new SQL.Database(bytes);
    } else {
      db = new SQL.Database();
    }

    const instance = new WorkingTableDatabase(db, filePath);
    instance.migrate();
    instance.ensureDefaultSettings();
    return instance;
  }

  private migrate(): void {
    this.db.run('PRAGMA foreign_keys = ON;');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        external_id TEXT,
        title TEXT NOT NULL,
        course_name TEXT NOT NULL DEFAULT '',
        due_at TEXT,
        priority TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'todo',
        url TEXT,
        description TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_source_external_id
        ON tasks (source, external_id)
        WHERE external_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS subtasks (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        title TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bilibili_courses (
        id TEXT PRIMARY KEY,
        bvid TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        up_name TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        course_type TEXT NOT NULL DEFAULT 'multi_p',
        total_duration_sec INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bilibili_episodes (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        bvid TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 1,
        title TEXT NOT NULL,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        watched_sec INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        last_watched_at TEXT,
        FOREIGN KEY (course_id) REFERENCES bilibili_courses(id) ON DELETE CASCADE,
        UNIQUE (course_id, bvid, page_number)
      );

      CREATE TABLE IF NOT EXISTS sync_logs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        event_type TEXT NOT NULL,
        item_count INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dismissed_external_tasks (
        source TEXT NOT NULL,
        external_id TEXT NOT NULL,
        dismissed_at TEXT NOT NULL,
        dismissed_status TEXT NOT NULL DEFAULT 'done',
        PRIMARY KEY (source, external_id)
      );
    `);
    this.ensureBilibiliEpisodesV2();
    this.ensureDismissedExternalTasksV2();
    this.persist();
  }

  private ensureDismissedExternalTasksV2(): void {
    const stmt = this.db.prepare('PRAGMA table_info(dismissed_external_tasks)');
    const columns: string[] = [];
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject() as { name: string };
        columns.push(row.name);
      }
    } finally {
      stmt.free();
    }

    if (columns.includes('dismissed_status')) {
      return;
    }

    this.db.run(
      `ALTER TABLE dismissed_external_tasks ADD COLUMN dismissed_status TEXT NOT NULL DEFAULT 'done'`
    );
  }

  private ensureBilibiliEpisodesV2(): void {
    const stmt = this.db.prepare('PRAGMA table_info(bilibili_episodes)');
    const columns: string[] = [];
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject() as { name: string };
        columns.push(row.name);
      }
    } finally {
      stmt.free();
    }

    if (columns.includes('sort_order')) {
      return;
    }

    this.db.run('PRAGMA foreign_keys = OFF;');
    try {
      this.db.run(`
        CREATE TABLE bilibili_episodes_new (
          id TEXT PRIMARY KEY,
          course_id TEXT NOT NULL,
          bvid TEXT NOT NULL,
          page_number INTEGER NOT NULL,
          sort_order INTEGER NOT NULL DEFAULT 1,
          title TEXT NOT NULL,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          watched_sec INTEGER NOT NULL DEFAULT 0,
          completed INTEGER NOT NULL DEFAULT 0,
          last_watched_at TEXT,
          FOREIGN KEY (course_id) REFERENCES bilibili_courses(id) ON DELETE CASCADE,
          UNIQUE (course_id, bvid, page_number)
        );
        INSERT INTO bilibili_episodes_new (
          id, course_id, bvid, page_number, sort_order, title, duration_sec, watched_sec, completed, last_watched_at
        )
        SELECT id, course_id, bvid, page_number, page_number, title, duration_sec, watched_sec, completed, last_watched_at
        FROM bilibili_episodes;
        DROP TABLE bilibili_episodes;
        ALTER TABLE bilibili_episodes_new RENAME TO bilibili_episodes;
      `);
    } finally {
      this.db.run('PRAGMA foreign_keys = ON;');
    }
  }

  private ensureDefaultSettings(): void {
    const defaults: Record<string, string> = {
      syncServerEnabled: JSON.stringify(true),
      syncServerPort: JSON.stringify(DEFAULT_SYNC_PORT),
      syncServerToken: JSON.stringify(crypto.randomBytes(16).toString('hex')),
      theme: JSON.stringify('light' satisfies ThemeMode),
      adapters: JSON.stringify(DEFAULT_ADAPTERS),
      globalShortcut: JSON.stringify(DEFAULT_GLOBAL_SHORTCUT),
    };

    let changed = false;
    for (const [key, value] of Object.entries(defaults)) {
      if (this.getRawSetting(key) === null) {
        this.db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
  }

  private getRawSetting(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM app_settings WHERE key = ?');
    stmt.bind([key]);
    try {
      if (stmt.step()) {
        const row = stmt.getAsObject() as { value: string };
        return row.value;
      }
      return null;
    } finally {
      stmt.free();
    }
  }

  private setRawSetting(key: string, value: unknown): void {
    this.db.run(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, JSON.stringify(value)]
    );
  }

  private parseSetting<T>(key: string, fallback: T): T {
    const raw = this.getRawSetting(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const data = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.filePath);
  }

  getSettings(): SyncSettings {
    const rawAdapters = this.parseSetting<Partial<Record<AdapterId, boolean>>>(
      'adapters',
      DEFAULT_ADAPTERS
    );
    return {
      syncServerEnabled: this.parseSetting<boolean>('syncServerEnabled', true),
      syncServerPort: this.parseSetting<number>('syncServerPort', DEFAULT_SYNC_PORT),
      syncServerToken: this.parseSetting<string>('syncServerToken', ''),
      theme: this.parseSetting<ThemeMode>('theme', 'light'),
      adapters: { ...DEFAULT_ADAPTERS, ...rawAdapters },
      globalShortcut: this.parseSetting<string>('globalShortcut', DEFAULT_GLOBAL_SHORTCUT),
    };
  }

  updateSettings(partial: Partial<SyncSettings>): SyncSettings {
    const current = this.getSettings();
    const next: SyncSettings = {
      ...current,
      ...partial,
      adapters: {
        ...current.adapters,
        ...(partial.adapters ?? {}),
      },
    };

    this.setRawSetting('syncServerEnabled', next.syncServerEnabled);
    this.setRawSetting('syncServerPort', next.syncServerPort);
    this.setRawSetting('syncServerToken', next.syncServerToken);
    this.setRawSetting('theme', next.theme);
    this.setRawSetting('adapters', next.adapters);
    this.setRawSetting('globalShortcut', next.globalShortcut);
    this.persist();
    return next;
  }

  regenerateSyncToken(): string {
    const token = crypto.randomBytes(16).toString('hex');
    this.setRawSetting('syncServerToken', token);
    this.persist();
    return token;
  }

  /**
   * Internal private metadata store in `app_settings`.
   * Keys written here are NOT returned by `getSettings()` and are NOT exported by `exportBackup()`.
   */
  getPrivateData<T>(key: string, fallback: T): T {
    return this.parseSetting<T>(key, fallback);
  }

  setPrivateData(key: string, value: unknown): void {
    this.setRawSetting(key, value);
    this.persist();
  }

  deletePrivateData(key: string): void {
    this.db.run('DELETE FROM app_settings WHERE key = ?', [key]);
    this.persist();
  }

  listTasks(): Task[] {
    const subtasksByTaskId = new Map<string, Subtask[]>();
    const subStmt = this.db.prepare(
      'SELECT id, task_id, title, completed, sort_order FROM subtasks ORDER BY sort_order ASC'
    );
    try {
      while (subStmt.step()) {
        const row = subStmt.getAsObject() as {
          id: string;
          task_id: string;
          title: string;
          completed: number;
          sort_order: number;
        };
        const list = subtasksByTaskId.get(row.task_id) ?? [];
        list.push({
          id: row.id,
          taskId: row.task_id,
          title: row.title,
          completed: row.completed === 1,
          sortOrder: row.sort_order,
        });
        subtasksByTaskId.set(row.task_id, list);
      }
    } finally {
      subStmt.free();
    }

    const tasks: Task[] = [];
    const taskStmt = this.db.prepare(`
      SELECT id, source, external_id, title, course_name, due_at, priority, status, url, description, created_at, updated_at
      FROM tasks
      ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at ASC, created_at DESC
    `);
    try {
      while (taskStmt.step()) {
        const row = taskStmt.getAsObject() as {
          id: string;
          source: TaskSource;
          external_id: string | null;
          title: string;
          course_name: string;
          due_at: string | null;
          priority: TaskPriority;
          status: TaskStatus;
          url: string | null;
          description: string | null;
          created_at: string;
          updated_at: string;
        };
        tasks.push({
          id: row.id,
          source: row.source,
          externalId: row.external_id,
          title: row.title,
          courseName: row.course_name,
          dueAt: row.due_at,
          priority: row.priority,
          status: row.status,
          url: row.url,
          description: row.description,
          subtasks: subtasksByTaskId.get(row.id) ?? [],
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        });
      }
    } finally {
      taskStmt.free();
    }

    return tasks;
  }

  getTaskById(id: string): Task | null {
    return this.listTasks().find((t) => t.id === id) ?? null;
  }

  createTask(input: CreateTaskInput): Task {
    const title = input.title.trim();
    if (!title) {
      throw new Error('任务标题不能为空');
    }

    const now = new Date().toISOString();
    const taskId = crypto.randomUUID();

    this.db.run(
      `INSERT INTO tasks (
         id, source, external_id, title, course_name, due_at, priority, status, url, description, created_at, updated_at
       ) VALUES (?, 'manual', NULL, ?, ?, ?, ?, 'todo', ?, ?, ?, ?)`,
      [
        taskId,
        title,
        (input.courseName ?? '').trim(),
        input.dueAt ?? null,
        input.priority ?? 'medium',
        input.url?.trim() || null,
        input.description?.trim() || null,
        now,
        now,
      ]
    );

    if (Array.isArray(input.subtasks)) {
      input.subtasks.forEach((subTitle, idx) => {
        const trimmed = subTitle.trim();
        if (!trimmed) return;
        this.db.run(
          `INSERT INTO subtasks (id, task_id, title, completed, sort_order)
           VALUES (?, ?, ?, 0, ?)`,
          [crypto.randomUUID(), taskId, trimmed, idx + 1]
        );
      });
    }

    this.persist();
    const created = this.getTaskById(taskId);
    if (!created) {
      throw new Error(`Failed to reload task ${taskId}`);
    }
    return created;
  }

  updateTask(id: string, patch: UpdateTaskInput): Task | null {
    const existing = this.getTaskById(id);
    if (!existing) return null;

    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error('任务标题不能为空');
    }

    const now = new Date().toISOString();
    this.db.run(
      `UPDATE tasks
       SET title = ?, course_name = ?, due_at = ?, priority = ?, status = ?, url = ?, description = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextTitle,
        patch.courseName !== undefined ? patch.courseName.trim() : existing.courseName,
        patch.dueAt !== undefined ? patch.dueAt : existing.dueAt,
        patch.priority ?? existing.priority,
        patch.status ?? existing.status,
        patch.url !== undefined ? patch.url?.trim() || null : existing.url,
        patch.description !== undefined ? patch.description?.trim() || null : existing.description,
        now,
        id,
      ]
    );

    this.persist();
    return this.getTaskById(id);
  }

  toggleTaskStatus(id: string): Task | null {
    const existing = this.getTaskById(id);
    if (!existing) return null;
    const nextStatus: TaskStatus = existing.status === 'done' ? 'todo' : 'done';
    return this.updateTask(id, { status: nextStatus });
  }

  deleteTask(id: string): boolean {
    const existing = this.getTaskById(id);
    if (!existing) return false;
    if (existing.externalId) {
      this.db.run(
        `INSERT OR REPLACE INTO dismissed_external_tasks (source, external_id, dismissed_at, dismissed_status)
         VALUES (?, ?, ?, ?)`,
        [existing.source, existing.externalId, new Date().toISOString(), existing.status]
      );
    }
    this.db.run('DELETE FROM tasks WHERE id = ?', [id]);
    this.persist();
    return true;
  }

  deleteCompletedTasks(): { deletedCount: number } {
    const doneRows: Array<{ id: string; source: TaskSource; external_id: string | null }> = [];
    const stmt = this.db.prepare(
      `SELECT id, source, external_id FROM tasks WHERE status = 'done'`
    );
    try {
      while (stmt.step()) {
        doneRows.push(
          stmt.getAsObject() as { id: string; source: TaskSource; external_id: string | null }
        );
      }
    } finally {
      stmt.free();
    }

    if (doneRows.length === 0) {
      return { deletedCount: 0 };
    }

    const now = new Date().toISOString();
    for (const row of doneRows) {
      if (row.external_id) {
        this.db.run(
          `INSERT OR REPLACE INTO dismissed_external_tasks (source, external_id, dismissed_at, dismissed_status)
           VALUES (?, ?, ?, 'done')`,
          [row.source, row.external_id, now]
        );
      }
    }

    this.db.run(`DELETE FROM tasks WHERE status = 'done'`);
    this.persist();
    return { deletedCount: doneRows.length };
  }

  addSubtask(taskId: string, title: string): Subtask {
    const trimmed = title.trim();
    if (!trimmed) {
      throw new Error('子任务标题不能为空');
    }

    const maxStmt = this.db.prepare(
      'SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM subtasks WHERE task_id = ?'
    );
    maxStmt.bind([taskId]);
    let nextOrder = 1;
    try {
      if (maxStmt.step()) {
        const row = maxStmt.getAsObject() as { max_order: number };
        nextOrder = (row.max_order ?? 0) + 1;
      }
    } finally {
      maxStmt.free();
    }

    const subtask: Subtask = {
      id: crypto.randomUUID(),
      taskId,
      title: trimmed,
      completed: false,
      sortOrder: nextOrder,
    };

    this.db.run(
      `INSERT INTO subtasks (id, task_id, title, completed, sort_order)
       VALUES (?, ?, ?, 0, ?)`,
      [subtask.id, subtask.taskId, subtask.title, subtask.sortOrder]
    );
    this.persist();
    return subtask;
  }

  toggleSubtask(subtaskId: string): Subtask | null {
    const stmt = this.db.prepare(
      'SELECT id, task_id, title, completed, sort_order FROM subtasks WHERE id = ?'
    );
    stmt.bind([subtaskId]);
    let row: {
      id: string;
      task_id: string;
      title: string;
      completed: number;
      sort_order: number;
    } | null = null;
    try {
      if (stmt.step()) {
        row = stmt.getAsObject() as {
          id: string;
          task_id: string;
          title: string;
          completed: number;
          sort_order: number;
        };
      }
    } finally {
      stmt.free();
    }

    if (!row) return null;
    const nextCompleted = row.completed === 1 ? 0 : 1;
    this.db.run('UPDATE subtasks SET completed = ? WHERE id = ?', [nextCompleted, subtaskId]);
    this.persist();

    return {
      id: row.id,
      taskId: row.task_id,
      title: row.title,
      completed: nextCompleted === 1,
      sortOrder: row.sort_order,
    };
  }

  deleteSubtask(subtaskId: string): boolean {
    const checkStmt = this.db.prepare('SELECT id FROM subtasks WHERE id = ?');
    checkStmt.bind([subtaskId]);
    let exists = false;
    try {
      exists = checkStmt.step();
    } finally {
      checkStmt.free();
    }
    if (!exists) return false;
    this.db.run('DELETE FROM subtasks WHERE id = ?', [subtaskId]);
    this.persist();
    return true;
  }

  private getExternalTaskDismissedStatus(
    source: TaskSource,
    externalId: string
  ): TaskStatus | null {
    const stmt = this.db.prepare(
      'SELECT dismissed_status FROM dismissed_external_tasks WHERE source = ? AND external_id = ?'
    );
    stmt.bind([source, externalId]);
    try {
      if (!stmt.step()) return null;
      const row = stmt.getAsObject() as { dismissed_status?: string };
      return row.dismissed_status === 'todo' ? 'todo' : 'done';
    } finally {
      stmt.free();
    }
  }

  upsertExternalTasks(
    source: TaskSource,
    items: ExternalTaskInput[]
  ): { inserted: number; updated: number; removed: number } {
    let inserted = 0;
    let updated = 0;
    let removed = 0;
    const now = new Date().toISOString();

    for (const item of items) {
      const existingStmt = this.db.prepare(
        'SELECT id, status, priority, course_name, due_at, url, description FROM tasks WHERE source = ? AND external_id = ?'
      );
      existingStmt.bind([source, item.externalId]);
      let existingRow: {
        id: string;
        status: TaskStatus;
        priority: TaskPriority;
        course_name: string;
        due_at: string | null;
        url: string | null;
        description: string | null;
      } | null = null;
      try {
        if (existingStmt.step()) {
          existingRow = existingStmt.getAsObject() as {
            id: string;
            status: TaskStatus;
            priority: TaskPriority;
            course_name: string;
            due_at: string | null;
            url: string | null;
            description: string | null;
          };
        }
      } finally {
        existingStmt.free();
      }

      if (item.expired) {
        if (existingRow && existingRow.status !== 'done') {
          this.db.run('DELETE FROM tasks WHERE id = ?', [existingRow.id]);
          removed += 1;
        }
        continue;
      }

      if (existingRow) {
        const nextStatus: TaskStatus =
          existingRow.status === 'done'
            ? 'done'
            : item.status ?? existingRow.status;
        const nextDueAt = item.dueAt ?? existingRow.due_at ?? null;
        const nextPriority: TaskPriority =
          item.dueAt == null
            ? existingRow.priority
            : item.priority ?? computePriorityFromDueAt(nextDueAt) ?? existingRow.priority;
        const nextCourseName =
          isGenericCourseName(item.courseName) && !isGenericCourseName(existingRow.course_name)
            ? existingRow.course_name
            : item.courseName;
        const nextUrl = item.url ?? existingRow.url ?? null;
        const nextDescription =
          item.description !== undefined ? item.description : existingRow.description;
        this.db.run(
          `UPDATE tasks
           SET title = ?, course_name = ?, due_at = ?, priority = ?, status = ?, url = ?, description = ?, updated_at = ?
           WHERE id = ?`,
          [
            item.title,
            nextCourseName,
            nextDueAt,
            nextPriority,
            nextStatus,
            nextUrl,
            nextDescription,
            now,
            existingRow.id,
          ]
        );
        updated += 1;
      } else {
        const incomingStatus: TaskStatus = item.status ?? 'todo';
        const dismissedStatus = this.getExternalTaskDismissedStatus(source, item.externalId);
        if (dismissedStatus) {
          if (dismissedStatus === 'todo' || incomingStatus === 'done') {
            continue;
          }
          this.db.run(
            'DELETE FROM dismissed_external_tasks WHERE source = ? AND external_id = ?',
            [source, item.externalId]
          );
        }

        const initialPriority: TaskPriority =
          item.priority ?? computePriorityFromDueAt(item.dueAt) ?? 'low';
        this.db.run(
          `INSERT INTO tasks (
             id, source, external_id, title, course_name, due_at, priority, status, url, description, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            source,
            item.externalId,
            item.title,
            item.courseName,
            item.dueAt,
            initialPriority,
            incomingStatus,
            item.url ?? null,
            item.description ?? null,
            now,
            now,
          ]
        );
        inserted += 1;
      }
    }

    if (inserted > 0 || updated > 0 || removed > 0) {
      this.persist();
    }
    return { inserted, updated, removed };
  }

  upsertBilibiliCourse(input: BilibiliCourseInput): BilibiliCourse {
    const now = new Date().toISOString();
    const totalDurationSec = input.episodes.reduce(
      (sum, ep) => sum + Math.max(0, Math.round(ep.durationSec)),
      0
    );
    const courseType: BilibiliCourseType =
      input.courseType ?? (input.episodes.length > 1 ? 'multi_p' : 'single');

    const checkStmt = this.db.prepare('SELECT id, created_at FROM bilibili_courses WHERE bvid = ?');
    checkStmt.bind([input.bvid]);
    let existing: { id: string; created_at: string } | null = null;
    try {
      if (checkStmt.step()) {
        existing = checkStmt.getAsObject() as { id: string; created_at: string };
      }
    } finally {
      checkStmt.free();
    }

    const courseId = existing?.id ?? crypto.randomUUID();

    if (existing) {
      this.db.run(
        `UPDATE bilibili_courses
         SET title = ?, up_name = ?, cover_url = ?, course_type = ?, total_duration_sec = ?, archived = 0, updated_at = ?
         WHERE id = ?`,
        [
          input.title,
          input.upName,
          input.coverUrl ?? null,
          courseType,
          totalDurationSec,
          now,
          courseId,
        ]
      );
    } else {
      this.db.run(
        `INSERT INTO bilibili_courses (
           id, bvid, title, up_name, cover_url, course_type, total_duration_sec, archived, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          courseId,
          input.bvid,
          input.title,
          input.upName,
          input.coverUrl ?? null,
          courseType,
          totalDurationSec,
          now,
          now,
        ]
      );
    }

    for (let idx = 0; idx < input.episodes.length; idx += 1) {
      const ep = input.episodes[idx];
      const epBvid = ep.bvid || input.bvid;
      const sortOrder = ep.sortOrder ?? idx + 1;
      const epStmt = this.db.prepare(
        'SELECT id, watched_sec, completed FROM bilibili_episodes WHERE course_id = ? AND bvid = ? AND page_number = ?'
      );
      epStmt.bind([courseId, epBvid, ep.pageNumber]);
      let existingEp: { id: string; watched_sec: number; completed: number } | null = null;
      try {
        if (epStmt.step()) {
          existingEp = epStmt.getAsObject() as {
            id: string;
            watched_sec: number;
            completed: number;
          };
        }
      } finally {
        epStmt.free();
      }

      if (existingEp) {
        this.db.run(
          `UPDATE bilibili_episodes
           SET sort_order = ?, title = ?, duration_sec = ?
           WHERE id = ?`,
          [sortOrder, ep.title, Math.max(0, Math.round(ep.durationSec)), existingEp.id]
        );
      } else {
        this.db.run(
          `INSERT INTO bilibili_episodes (
             id, course_id, bvid, page_number, sort_order, title, duration_sec, watched_sec, completed, last_watched_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            courseId,
            epBvid,
            ep.pageNumber,
            sortOrder,
            ep.title,
            Math.max(0, Math.round(ep.durationSec)),
            Math.max(0, Math.round(ep.watchedSec ?? 0)),
            ep.completed ? 1 : 0,
            null,
          ]
        );
      }
    }

    this.persist();
    const course = this.listBilibiliCourses(true).find((c) => c.id === courseId);
    if (!course) {
      throw new Error(`Failed to reload bilibili course ${courseId}`);
    }
    return course;
  }

  listBilibiliCourses(includeArchived = false): BilibiliCourse[] {
    const episodesByCourseId = new Map<string, BilibiliEpisode[]>();
    const epStmt = this.db.prepare(
      `SELECT id, course_id, bvid, page_number, sort_order, title, duration_sec, watched_sec, completed, last_watched_at
       FROM bilibili_episodes
       ORDER BY sort_order ASC, page_number ASC`
    );
    try {
      while (epStmt.step()) {
        const row = epStmt.getAsObject() as {
          id: string;
          course_id: string;
          bvid: string;
          page_number: number;
          sort_order: number;
          title: string;
          duration_sec: number;
          watched_sec: number;
          completed: number;
          last_watched_at: string | null;
        };
        const list = episodesByCourseId.get(row.course_id) ?? [];
        list.push({
          id: row.id,
          courseId: row.course_id,
          bvid: row.bvid,
          pageNumber: row.page_number,
          sortOrder: row.sort_order,
          title: row.title,
          durationSec: row.duration_sec,
          watchedSec: row.watched_sec,
          completed: row.completed === 1,
          lastWatchedAt: row.last_watched_at,
        });
        episodesByCourseId.set(row.course_id, list);
      }
    } finally {
      epStmt.free();
    }

    const courses: BilibiliCourse[] = [];
    const sql = includeArchived
      ? 'SELECT id, bvid, title, up_name, cover_url, course_type, total_duration_sec, archived, created_at, updated_at FROM bilibili_courses ORDER BY updated_at DESC'
      : 'SELECT id, bvid, title, up_name, cover_url, course_type, total_duration_sec, archived, created_at, updated_at FROM bilibili_courses WHERE archived = 0 ORDER BY updated_at DESC';
    const courseStmt = this.db.prepare(sql);
    try {
      while (courseStmt.step()) {
        const row = courseStmt.getAsObject() as {
          id: string;
          bvid: string;
          title: string;
          up_name: string;
          cover_url: string | null;
          course_type: BilibiliCourseType;
          total_duration_sec: number;
          archived: number;
          created_at: string;
          updated_at: string;
        };
        courses.push({
          id: row.id,
          bvid: row.bvid,
          title: row.title,
          upName: row.up_name,
          coverUrl: row.cover_url,
          courseType: row.course_type,
          totalDurationSec: row.total_duration_sec,
          archived: row.archived === 1,
          episodes: episodesByCourseId.get(row.id) ?? [],
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        });
      }
    } finally {
      courseStmt.free();
    }
    return courses;
  }

  getBilibiliWhitelist(): string[] {
    const bvids = new Set<string>();
    const courseStmt = this.db.prepare(
      'SELECT bvid FROM bilibili_courses WHERE archived = 0 ORDER BY updated_at DESC'
    );
    try {
      while (courseStmt.step()) {
        const row = courseStmt.getAsObject() as { bvid: string };
        bvids.add(row.bvid);
      }
    } finally {
      courseStmt.free();
    }

    const epStmt = this.db.prepare(`
      SELECT DISTINCT e.bvid
      FROM bilibili_episodes e
      INNER JOIN bilibili_courses c ON c.id = e.course_id
      WHERE c.archived = 0
    `);
    try {
      while (epStmt.step()) {
        const row = epStmt.getAsObject() as { bvid: string };
        bvids.add(row.bvid);
      }
    } finally {
      epStmt.free();
    }
    return Array.from(bvids);
  }

  toggleBilibiliEpisodeCompleted(
    episodeId: string,
    completed?: boolean
  ): BilibiliEpisode | null {
    const stmt = this.db.prepare(
      `SELECT id, course_id, bvid, page_number, sort_order, title, duration_sec, watched_sec, completed, last_watched_at
       FROM bilibili_episodes WHERE id = ?`
    );
    stmt.bind([episodeId]);
    type BilibiliEpisodeRow = {
      id: string;
      course_id: string;
      bvid: string;
      page_number: number;
      sort_order: number;
      title: string;
      duration_sec: number;
      watched_sec: number;
      completed: number;
      last_watched_at: string | null;
    };
    let row: BilibiliEpisodeRow | null = null;
    try {
      if (stmt.step()) {
        row = stmt.getAsObject() as unknown as BilibiliEpisodeRow;
      }
    } finally {
      stmt.free();
    }

    if (!row) return null;
    const nextCompleted = completed !== undefined ? completed : row.completed !== 1;
    const now = new Date().toISOString();
    const nextLastWatched = nextCompleted ? now : row.last_watched_at;

    this.db.run(
      'UPDATE bilibili_episodes SET completed = ?, last_watched_at = ? WHERE id = ?',
      [nextCompleted ? 1 : 0, nextLastWatched, episodeId]
    );
    this.db.run('UPDATE bilibili_courses SET updated_at = ? WHERE id = ?', [now, row.course_id]);
    this.persist();

    return {
      id: row.id,
      courseId: row.course_id,
      bvid: row.bvid,
      pageNumber: row.page_number,
      sortOrder: row.sort_order,
      title: row.title,
      durationSec: row.duration_sec,
      watchedSec: row.watched_sec,
      completed: nextCompleted,
      lastWatchedAt: nextLastWatched,
    };
  }

  setBilibiliCourseArchived(courseId: string, archived: boolean): boolean {
    const check = this.db.prepare('SELECT id FROM bilibili_courses WHERE id = ?');
    check.bind([courseId]);
    let exists = false;
    try {
      exists = check.step();
    } finally {
      check.free();
    }
    if (!exists) return false;

    this.db.run('UPDATE bilibili_courses SET archived = ?, updated_at = ? WHERE id = ?', [
      archived ? 1 : 0,
      new Date().toISOString(),
      courseId,
    ]);
    this.persist();
    return true;
  }

  deleteBilibiliCourse(courseId: string): boolean {
    const check = this.db.prepare('SELECT id FROM bilibili_courses WHERE id = ?');
    check.bind([courseId]);
    let exists = false;
    try {
      exists = check.step();
    } finally {
      check.free();
    }
    if (!exists) return false;

    this.db.run('DELETE FROM bilibili_courses WHERE id = ?', [courseId]);
    this.persist();
    return true;
  }

  recordBilibiliProgress(
    payload: BilibiliProgressPayload
  ): { matched: boolean; completed: boolean } {
    const stmt = this.db.prepare(`
      SELECT e.id, e.duration_sec, e.completed
      FROM bilibili_episodes e
      INNER JOIN bilibili_courses c ON c.id = e.course_id
      WHERE e.bvid = ? AND e.page_number = ? AND c.archived = 0
      LIMIT 1
    `);
    stmt.bind([payload.bvid, payload.pageNumber]);

    let row: { id: string; duration_sec: number; completed: number } | null = null;
    try {
      if (stmt.step()) {
        row = stmt.getAsObject() as {
          id: string;
          duration_sec: number;
          completed: number;
        };
      }
    } finally {
      stmt.free();
    }

    if (!row) {
      return { matched: false, completed: false };
    }

    const effectiveDuration =
      payload.durationSec > 0 ? Math.round(payload.durationSec) : row.duration_sec;
    const watchedSec = Math.max(0, Math.round(payload.watchedSec));
    const reachedThreshold =
      effectiveDuration > 0 && watchedSec / effectiveDuration >= BILIBILI_AUTO_COMPLETE_RATIO;
    const nextCompleted = row.completed === 1 || reachedThreshold;
    const now = new Date().toISOString();

    this.db.run(
      `UPDATE bilibili_episodes
       SET watched_sec = ?, duration_sec = ?, completed = ?, last_watched_at = ?
       WHERE id = ?`,
      [watchedSec, effectiveDuration, nextCompleted ? 1 : 0, now, row.id]
    );
    this.persist();

    return { matched: true, completed: nextCompleted };
  }

  addSyncLog(entry: {
    source: string;
    eventType: SyncLogEventType;
    itemCount: number;
    summary: string;
  }): SyncLogEntry {
    const created: SyncLogEntry = {
      id: crypto.randomUUID(),
      source: entry.source,
      eventType: entry.eventType,
      itemCount: entry.itemCount,
      summary: entry.summary,
      createdAt: new Date().toISOString(),
    };

    this.db.run(
      `INSERT INTO sync_logs (id, source, event_type, item_count, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        created.id,
        created.source,
        created.eventType,
        created.itemCount,
        created.summary,
        created.createdAt,
      ]
    );
    this.persist();
    return created;
  }

  listSyncLogs(limit = 50): SyncLogEntry[] {
    const logs: SyncLogEntry[] = [];
    const stmt = this.db.prepare(
      `SELECT id, source, event_type, item_count, summary, created_at
       FROM sync_logs
       ORDER BY created_at DESC
       LIMIT ?`
    );
    stmt.bind([limit]);
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject() as {
          id: string;
          source: string;
          event_type: SyncLogEventType;
          item_count: number;
          summary: string;
          created_at: string;
        };
        logs.push({
          id: row.id,
          source: row.source,
          eventType: row.event_type,
          itemCount: row.item_count,
          summary: row.summary,
          createdAt: row.created_at,
        });
      }
    } finally {
      stmt.free();
    }
    return logs;
  }

  exportBackup(): BackupPayload {
    return {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      tasks: this.listTasks(),
      bilibiliCourses: this.listBilibiliCourses(true),
      syncLogs: this.listSyncLogs(200),
    };
  }

  importBackup(payload: Partial<BackupPayload>): {
    tasksImported: number;
    coursesImported: number;
  } {
    let tasksImported = 0;
    let coursesImported = 0;

    if (Array.isArray(payload.tasks)) {
      for (const task of payload.tasks) {
        if (!task || typeof task.id !== 'string' || typeof task.title !== 'string') {
          continue;
        }
        const existsStmt = this.db.prepare('SELECT id FROM tasks WHERE id = ?');
        existsStmt.bind([task.id]);
        let exists = false;
        try {
          exists = existsStmt.step();
        } finally {
          existsStmt.free();
        }

        if (exists) {
          this.db.run(
            `UPDATE tasks
             SET title = ?, course_name = ?, due_at = ?, priority = ?, status = ?, url = ?, description = ?, updated_at = ?
             WHERE id = ?`,
            [
              task.title,
              task.courseName ?? '',
              task.dueAt ?? null,
              task.priority ?? 'medium',
              task.status ?? 'todo',
              task.url ?? null,
              task.description ?? null,
              task.updatedAt ?? new Date().toISOString(),
              task.id,
            ]
          );
        } else {
          this.db.run(
            `INSERT INTO tasks (
               id, source, external_id, title, course_name, due_at, priority, status, url, description, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              task.id,
              task.source ?? 'manual',
              task.externalId ?? null,
              task.title,
              task.courseName ?? '',
              task.dueAt ?? null,
              task.priority ?? 'medium',
              task.status ?? 'todo',
              task.url ?? null,
              task.description ?? null,
              task.createdAt ?? new Date().toISOString(),
              task.updatedAt ?? new Date().toISOString(),
            ]
          );
        }

        if (Array.isArray(task.subtasks)) {
          for (const sub of task.subtasks) {
            if (!sub || typeof sub.id !== 'string' || typeof sub.title !== 'string') continue;
            this.db.run(
              `INSERT INTO subtasks (id, task_id, title, completed, sort_order)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 title = excluded.title,
                 completed = excluded.completed,
                 sort_order = excluded.sort_order`,
              [sub.id, task.id, sub.title, sub.completed ? 1 : 0, sub.sortOrder ?? 0]
            );
          }
        }
        tasksImported += 1;
      }
    }

    if (Array.isArray(payload.bilibiliCourses)) {
      for (const course of payload.bilibiliCourses) {
        if (!course || typeof course.bvid !== 'string' || !Array.isArray(course.episodes)) {
          continue;
        }
        const saved = this.upsertBilibiliCourse({
          bvid: course.bvid,
          title: course.title,
          upName: course.upName ?? '',
          coverUrl: course.coverUrl ?? null,
          courseType: course.courseType,
          episodes: course.episodes.map((ep, idx) => ({
            bvid: ep.bvid || course.bvid,
            pageNumber: ep.pageNumber,
            sortOrder: ep.sortOrder ?? idx + 1,
            title: ep.title,
            durationSec: ep.durationSec,
            watchedSec: ep.watchedSec,
            completed: ep.completed,
          })),
        });
        for (const ep of course.episodes) {
          const target = saved.episodes.find(
            (e) => e.bvid === (ep.bvid || course.bvid) && e.pageNumber === ep.pageNumber
          );
          if (target) {
            this.db.run(
              `UPDATE bilibili_episodes
               SET watched_sec = ?, completed = ?, last_watched_at = ?
               WHERE id = ?`,
              [
                Math.max(0, Math.round(ep.watchedSec ?? 0)),
                ep.completed ? 1 : 0,
                ep.lastWatchedAt ?? null,
                target.id,
              ]
            );
          }
        }
        if (course.archived) {
          this.db.run('UPDATE bilibili_courses SET archived = 1 WHERE id = ?', [saved.id]);
        }
        coursesImported += 1;
      }
    }

    this.persist();
    return { tasksImported, coursesImported };
  }

  close(): void {
    this.persist();
    this.db.close();
  }
}
