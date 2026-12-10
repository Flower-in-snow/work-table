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
      setSettings(FALLBACK_SETTINGS);
      setSyncState(FALLBACK_SYNC_STATE);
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
    if (!bridge) return;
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
    if (!bridge) return;
    const next = await bridge.updateSyncPort(port);
    setSyncState(next);
  };

  const handleRegenerateToken = async () => {
    const bridge = window.workingTable;
    if (!bridge) return;
    const next = await bridge.regenerateSyncToken();
    setSyncState(next);
  };

  const handleUpdateAdapters = async (adapters: Record<AdapterId, boolean>) => {
    const bridge = window.workingTable;
    if (!bridge) return;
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
    if (!bridge) return;
    await bridge.createTask(input);
    await refreshTasks();
  };

  const handleUpdateTask = async (id: string, patch: UpdateTaskInput) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.updateTask(id, patch);
    await refreshTasks();
  };

  const handleToggleTaskStatus = async (id: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.toggleTaskStatus(id);
    await refreshTasks();
  };

  const handleDeleteTask = async (id: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.deleteTask(id);
    await refreshTasks();
  };

  const handleAddSubtask = async (taskId: string, title: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.addSubtask(taskId, title);
    await refreshTasks();
  };

  const handleToggleSubtask = async (subtaskId: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.toggleSubtask(subtaskId);
    await refreshTasks();
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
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
    if (!bridge) return;
    await bridge.importBilibiliCourse(input);
    await refreshCourses();
  };

  const handleToggleBilibiliEpisode = async (episodeId: string, completed?: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.toggleBilibiliEpisode(episodeId, completed);
    await refreshCourses();
  };

  const handleSetBilibiliArchived = async (courseId: string, archived: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.setBilibiliCourseArchived(courseId, archived);
    await refreshCourses();
  };

  const handleDeleteBilibiliCourse = async (courseId: string) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    await bridge.deleteBilibiliCourse(courseId);
    await refreshCourses();
  };

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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
  );
};
