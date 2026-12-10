import React, { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_GLOBAL_SHORTCUT,
  DEFAULT_SYNC_HOST,
  DEFAULT_SYNC_PORT,
  type AdapterId,
  type BilibiliCourse,
  type BilibiliCourseInput,
  type CreateTaskInput,
  type ParsedBilibiliPreview,
  type SyncLogEntry,
  type SyncServerState,
  type SyncSettings,
  type Task,
  type UpdateTaskInput,
} from '@workingtable/shared';
import { Sidebar, type NavTab } from './components/Sidebar.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { DeadlinesPage } from './pages/DeadlinesPage.js';
import { BilibiliPage } from './pages/BilibiliPage.js';
import { SyncSettingsPage } from './pages/SyncSettingsPage.js';
import { AnimatePresence, motion } from 'motion/react';
import { Atmosphere } from './components/Atmosphere.js';
import { LogoMark } from './components/Illustrations.js';
import { pageVariants } from './components/Motion.js';

const FALLBACK_SETTINGS: SyncSettings = {
  syncServerEnabled: true,
  syncServerPort: DEFAULT_SYNC_PORT,
  syncServerToken: 'browser-preview-token',
  theme: 'light',
  adapters: {
    chaoxing: true,
    bilibili: true,
    zhihuishu: false,
    icourse163: false,
  },
  globalShortcut: DEFAULT_GLOBAL_SHORTCUT,
};

const FALLBACK_SYNC_STATE: SyncServerState = {
  enabled: false,
  running: false,
  host: DEFAULT_SYNC_HOST,
  port: DEFAULT_SYNC_PORT,
  token: 'browser-preview-token',
  lastError: '当前处于纯浏览器预览模式，请通过 Electron 桌面端启动完整本地服务。',
  lastSyncAt: null,
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [settings, setSettings] = useState<SyncSettings | null>(null);
  const [syncState, setSyncState] = useState<SyncServerState | null>(null);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [bilibiliCourses, setBilibiliCourses] = useState<BilibiliCourse[]>([]);
  const [togglingSync, setTogglingSync] = useState(false);

  const refreshTasks = useCallback(async () => {
    const bridge = window.workingTable;
    if (!bridge) return;
    setTasks(await bridge.listTasks());
  }, []);

  const refreshCourses = useCallback(async () => {
    const bridge = window.workingTable;
    if (!bridge) return;
    setBilibiliCourses(await bridge.listBilibiliCourses(true));
  }, []);

  const loadInitialData = useCallback(async () => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const preview = await import('./dev/previewData.js');
        setSettings(preview.PREVIEW_SETTINGS);
        setSyncState(preview.createPreviewSyncState());
        setSyncLogs(preview.createPreviewSyncLogs());
        setTasks(preview.createPreviewTasks());
        setBilibiliCourses(preview.createPreviewCourses());
      } else {
        setSettings(FALLBACK_SETTINGS);
        setSyncState(FALLBACK_SYNC_STATE);
      }
      return;
    }

    const [loadedSettings, loadedSyncState, loadedLogs, loadedTasks, loadedCourses] =
      await Promise.all([
        bridge.getSettings(),
        bridge.getSyncState(),
        bridge.listSyncLogs(50),
        bridge.listTasks(),
        bridge.listBilibiliCourses(true),
      ]);
    setSettings(loadedSettings);
    setSyncState(loadedSyncState);
    setSyncLogs(loadedLogs);
    setTasks(loadedTasks);
    setBilibiliCourses(loadedCourses);
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const theme = settings?.theme ?? 'light';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [settings?.theme]);

  useEffect(() => {
    const bridge = window.workingTable;
    if (!bridge) return;

    const unsubState = bridge.onSyncStateChanged((nextState) => {
      setSyncState(nextState);
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              syncServerEnabled: nextState.enabled,
              syncServerPort: nextState.port,
              syncServerToken: nextState.token,
            }
          : prev
      );
    });

    const unsubLog = bridge.onSyncLogAdded((entry) => {
      setSyncLogs((prev) => [entry, ...prev].slice(0, 50));
    });

    const unsubTasks = bridge.onTasksUpdated(() => {
      void refreshTasks();
    });

    const unsubBilibili = bridge.onBilibiliUpdated(() => {
      void refreshCourses();
    });

    return () => {
      unsubState();
      unsubLog();
      unsubTasks();
      unsubBilibili();
    };
  }, [refreshTasks, refreshCourses]);

  const handleToggleSync = async (enabled: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setSyncState((prev) =>
          prev ? { ...prev, enabled, running: enabled, lastError: null } : prev
        );
        setSettings((prev) => (prev ? { ...prev, syncServerEnabled: enabled } : prev));
      }
      return;
    }
    setTogglingSync(true);
    try {
      const next = await bridge.toggleSyncServer(enabled);
      setSyncState(next);
    } finally {
      setTogglingSync(false);
    }
  };

  const handleUpdatePort = async (port: number) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setSyncState((prev) => (prev ? { ...prev, port } : prev));
        setSettings((prev) => (prev ? { ...prev, syncServerPort: port } : prev));
      }
      return;
    }
    const next = await bridge.updateSyncPort(port);
    setSyncState(next);
  };

  const handleRegenerateToken = async () => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const nextToken = `wt_preview_${Math.random().toString(16).slice(2, 18)}`;
        setSyncState((prev) => (prev ? { ...prev, token: nextToken } : prev));
        setSettings((prev) => (prev ? { ...prev, syncServerToken: nextToken } : prev));
      }
      return;
    }
    const next = await bridge.regenerateSyncToken();
    setSyncState(next);
  };

  const handleUpdateAdapters = async (adapters: Record<AdapterId, boolean>) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setSettings((prev) => (prev ? { ...prev, adapters } : prev));
      }
      return;
    }
    const updated = await bridge.updateSettings({ adapters });
    setSettings(updated);
  };

  const handleToggleTheme = async () => {
    const currentTheme = settings?.theme ?? 'light';
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    const bridge = window.workingTable;
    if (!bridge) {
      setSettings((prev) => (prev ? { ...prev, theme: nextTheme } : prev));
      return;
    }
    const updated = await bridge.updateSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const handleExportBackup = async () => {
    const bridge = window.workingTable;
    if (!bridge) return { saved: false };
    return bridge.exportBackup();
  };

  const handleImportBackup = async () => {
    const bridge = window.workingTable;
    if (!bridge) return { imported: false };
    const res = await bridge.importBackup();
    if (res.imported) {
      await Promise.all([refreshTasks(), refreshCourses()]);
    }
    return res;
  };

  const handleOpenExternal = (url: string) => {
    const bridge = window.workingTable;
    if (bridge) {
      void bridge.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // Task CRUD handlers
  const handleCreateTask = async (input: CreateTaskInput) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const now = new Date().toISOString();
        const taskId = `preview-task-${Date.now()}`;
        const newTask: Task = {
          id: taskId,
          source: 'manual',
          externalId: null,
          title: input.title,
          courseName: input.courseName ?? '',
          dueAt: input.dueAt ?? null,
          priority: input.priority ?? 'medium',
          status: 'todo',
          url: input.url ?? null,
          description: input.description ?? null,
          subtasks: (input.subtasks ?? []).map((title, idx) => ({
            id: `preview-sub-${Date.now()}-${idx}`,
            taskId,
            title,
            completed: false,
            sortOrder: idx + 1,
          })),
          createdAt: now,
          updatedAt: now,
        };
        setTasks((prev) => [newTask, ...prev]);
      }
      return;
    }
    await bridge.createTask(input);
    await refreshTasks();
  };

  const handleUpdateTask = async (id: string, patch: UpdateTaskInput) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const now = new Date().toISOString();
        setTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: now } : t))
        );
      }
      return;
    }
    await bridge.updateTask(id, patch);
    await refreshTasks();
  };

  const handleToggleTaskStatus = async (id: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const now = new Date().toISOString();
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id
              ? { ...t, status: t.status === 'done' ? 'todo' : 'done', updatedAt: now }
              : t
          )
        );
      }
      return;
    }
    await bridge.toggleTaskStatus(id);
    await refreshTasks();
  };

  const handleDeleteTask = async (id: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
      }
      return;
    }
    await bridge.deleteTask(id);
    await refreshTasks();
  };

  const handleAddSubtask = async (taskId: string, title: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const now = new Date().toISOString();
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  subtasks: [
                    ...t.subtasks,
                    {
                      id: `preview-sub-${Date.now()}`,
                      taskId,
                      title,
                      completed: false,
                      sortOrder: t.subtasks.length + 1,
                    },
                  ],
                  updatedAt: now,
                }
              : t
          )
        );
      }
      return;
    }
    await bridge.addSubtask(taskId, title);
    await refreshTasks();
  };

  const handleToggleSubtask = async (subtaskId: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setTasks((prev) =>
          prev.map((t) => ({
            ...t,
            subtasks: t.subtasks.map((s) =>
              s.id === subtaskId ? { ...s, completed: !s.completed } : s
            ),
          }))
        );
      }
      return;
    }
    await bridge.toggleSubtask(subtaskId);
    await refreshTasks();
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setTasks((prev) =>
          prev.map((t) => ({
            ...t,
            subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
          }))
        );
      }
      return;
    }
    await bridge.deleteSubtask(subtaskId);
    await refreshTasks();
  };

  // Bilibili handlers
  const handleParseBilibiliUrl = async (rawInput: string): Promise<ParsedBilibiliPreview> => {
    const bridge = window.workingTable;
    if (!bridge) {
      throw new Error('请通过 Electron 桌面端解析 B 站链接');
    }
    return bridge.parseBilibiliUrl(rawInput);
  };

  const handleImportBilibiliCourse = async (input: BilibiliCourseInput) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        const now = new Date().toISOString();
        const courseId = `preview-course-${Date.now()}`;
        const episodes = input.episodes.map((ep, idx) => ({
          id: `preview-ep-${Date.now()}-${idx}`,
          courseId,
          bvid: ep.bvid,
          pageNumber: ep.pageNumber,
          sortOrder: ep.sortOrder ?? idx + 1,
          title: ep.title,
          durationSec: ep.durationSec,
          watchedSec: ep.watchedSec ?? 0,
          completed: ep.completed ?? false,
          lastWatchedAt: null,
        }));
        const course: BilibiliCourse = {
          id: courseId,
          bvid: input.bvid,
          title: input.title,
          upName: input.upName,
          coverUrl: input.coverUrl ?? null,
          courseType: input.courseType ?? (episodes.length > 1 ? 'multi_p' : 'single'),
          totalDurationSec: episodes.reduce((s, e) => s + e.durationSec, 0),
          archived: false,
          episodes,
          createdAt: now,
          updatedAt: now,
        };
        setBilibiliCourses((prev) => [course, ...prev]);
      }
      return;
    }
    await bridge.importBilibiliCourse(input);
    await refreshCourses();
  };

  const handleToggleBilibiliEpisode = async (episodeId: string, completed?: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setBilibiliCourses((prev) =>
          prev.map((c) => ({
            ...c,
            episodes: c.episodes.map((ep) =>
              ep.id === episodeId
                ? {
                    ...ep,
                    completed: completed ?? !ep.completed,
                    watchedSec: completed ?? !ep.completed ? ep.durationSec : 0,
                  }
                : ep
            ),
          }))
        );
      }
      return;
    }
    await bridge.toggleBilibiliEpisode(episodeId, completed);
    await refreshCourses();
  };

  const handleSetBilibiliArchived = async (courseId: string, archived: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setBilibiliCourses((prev) =>
          prev.map((c) => (c.id === courseId ? { ...c, archived } : c))
        );
      }
      return;
    }
    await bridge.setBilibiliCourseArchived(courseId, archived);
    await refreshCourses();
  };

  const handleDeleteBilibiliCourse = async (courseId: string) => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        setBilibiliCourses((prev) => prev.filter((c) => c.id !== courseId));
      }
      return;
    }
    await bridge.deleteBilibiliCourse(courseId);
    await refreshCourses();
  };

  const isElectron = typeof window !== 'undefined' && Boolean(window.workingTable);

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {isElectron && (
        <header className="wt-titlebar-drag shrink-0 h-8 px-3 flex items-center gap-2 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] select-none transition-colors duration-500">
          <LogoMark size={16} className="shrink-0" />
          <span className="text-[11px] font-medium text-[var(--text-muted)] tracking-wide">
            WorkingTable 工作面板
          </span>
        </header>
      )}

      <div className="flex-1 min-h-0 overflow-hidden flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        syncState={syncState}
        theme={settings?.theme ?? 'light'}
        onToggleTheme={() => void handleToggleTheme()}
      />

      <main className="relative flex-1 min-w-0 h-full overflow-hidden flex flex-col">
        <Atmosphere />
        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="relative z-10 max-w-5xl w-full mx-auto flex-1 min-h-0 flex flex-col px-6 pt-7 pb-5 lg:px-8"
        >
          {activeTab === 'overview' && (
            <OverviewPage
              syncState={syncState}
              syncLogs={syncLogs}
              tasks={tasks}
              bilibiliCourses={bilibiliCourses}
              togglingSync={togglingSync}
              onToggleSync={(next) => void handleToggleSync(next)}
              onToggleTaskStatus={handleToggleTaskStatus}
              onOpenExternal={handleOpenExternal}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'deadlines' && (
            <DeadlinesPage
              tasks={tasks}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onToggleTaskStatus={handleToggleTaskStatus}
              onDeleteTask={handleDeleteTask}
              onAddSubtask={handleAddSubtask}
              onToggleSubtask={handleToggleSubtask}
              onDeleteSubtask={handleDeleteSubtask}
              onOpenExternal={handleOpenExternal}
            />
          )}

          {activeTab === 'bilibili' && (
            <BilibiliPage
              courses={bilibiliCourses}
              onParseUrl={handleParseBilibiliUrl}
              onImportCourse={handleImportBilibiliCourse}
              onToggleEpisode={handleToggleBilibiliEpisode}
              onSetArchived={handleSetBilibiliArchived}
              onDeleteCourse={handleDeleteBilibiliCourse}
              onOpenExternal={handleOpenExternal}
            />
          )}

          {activeTab === 'sync' && (
            <SyncSettingsPage
              settings={settings}
              syncState={syncState}
              syncLogs={syncLogs}
              togglingSync={togglingSync}
              onToggleSync={(next) => void handleToggleSync(next)}
              onUpdatePort={handleUpdatePort}
              onRegenerateToken={handleRegenerateToken}
              onUpdateAdapters={handleUpdateAdapters}
              onToggleTheme={() => void handleToggleTheme()}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </motion.div>
        </AnimatePresence>
      </main>
      </div>
    </div>
  );
};
