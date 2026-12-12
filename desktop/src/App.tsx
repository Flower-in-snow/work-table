import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_GLOBAL_SHORTCUT,
  DEFAULT_SYNC_HOST,
  DEFAULT_SYNC_PORT,
  FALLBACK_SPLASH_ANCHORS,
  type AdapterId,
  type BilibiliCourse,
  type BilibiliCourseInput,
  type ChaoxingAccountStatus,
  type ChaoxingCourseSummary,
  type ChaoxingDesktopSyncProgress,
  type ChaoxingDesktopSyncResult,
  type ChaoxingLoginTestInput,
  type ChaoxingLoginTestResult,
  type CreateTaskInput,
  type ParsedBilibiliPreview,
  type SaveChaoxingAccountInput,
  type SplashAnchors,
  type SyncLogEntry,
  type SyncServerState,
  type SyncSettings,
  type Task,
  type UpdateTaskInput,
} from '@workingtable/shared';
import { Sidebar, type NavTab } from './components/Sidebar.js';
import { ChaoxingCoursesModal } from './components/ChaoxingCoursesModal.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { DeadlinesPage, type ChaoxingSyncBannerNotice } from './pages/DeadlinesPage.js';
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

const FALLBACK_CHAOXING_STATUS: ChaoxingAccountStatus = {
  hasCredentials: false,
  maskedPhone: null,
  autoLoginEnabled: true,
  autoSyncOnLaunch: false,
  credentialVersion: 0,
  selectedCourseKeys: [],
  savedCourses: [],
  lastLoginTestAt: null,
  lastDesktopSyncAt: null,
  safeStorageAvailable: false,
};

function measureSplashAnchors(): SplashAnchors {
  const logoEl = document.querySelector<HTMLElement>('[data-splash-anchor="logo"]');
  const wordmarkEl = document.querySelector<HTMLElement>('[data-splash-anchor="wordmark"]');
  const logoRect = logoEl?.getBoundingClientRect();
  const wordmarkRect = wordmarkEl?.getBoundingClientRect();

  return {
    logoRect:
      logoRect && logoRect.width > 0 && logoRect.height > 0
        ? {
            left: logoRect.left,
            top: logoRect.top,
            width: logoRect.width,
            height: logoRect.height,
          }
        : { ...FALLBACK_SPLASH_ANCHORS.logoRect },
    wordmarkRect:
      wordmarkRect && wordmarkRect.width > 0 && wordmarkRect.height > 0
        ? {
            left: wordmarkRect.left,
            top: wordmarkRect.top,
            width: wordmarkRect.width,
            height: wordmarkRect.height,
          }
        : { ...FALLBACK_SPLASH_ANCHORS.wordmarkRect },
  };
}

export const App: React.FC = () => {
  const isElectron = typeof window !== 'undefined' && Boolean(window.workingTable);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [settings, setSettings] = useState<SyncSettings | null>(null);
  const [syncState, setSyncState] = useState<SyncServerState | null>(null);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [bilibiliCourses, setBilibiliCourses] = useState<BilibiliCourse[]>([]);
  const [togglingSync, setTogglingSync] = useState(false);

  const [chaoxingStatus, setChaoxingStatus] = useState<ChaoxingAccountStatus | null>(null);
  const [chaoxingSyncing, setChaoxingSyncing] = useState(false);
  const [chaoxingSyncProgress, setChaoxingSyncProgress] =
    useState<ChaoxingDesktopSyncProgress | null>(null);
  const [chaoxingSyncNotice, setChaoxingSyncNotice] =
    useState<ChaoxingSyncBannerNotice | null>(null);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseModalMode, setCourseModalMode] = useState<'manage' | 'pick-and-sync'>('manage');
  const [courseModalCourses, setCourseModalCourses] = useState<ChaoxingCourseSummary[]>([]);
  const [courseModalLoading, setCourseModalLoading] = useState(false);
  const [courseModalError, setCourseModalError] = useState<string | null>(null);

  const [splashGate, setSplashGate] = useState<'checking' | 'waiting' | 'open'>(() =>
    isElectron ? 'checking' : 'open'
  );
  const [splashLaunchWasActive, setSplashLaunchWasActive] = useState(false);
  const [splashEnabled, setSplashEnabled] = useState(true);
  const [replayingSplash, setReplayingSplash] = useState(false);
  const [initialDataLoaded, setInitialDataLoaded] = useState(false);
  const rendererReadySentRef = useRef(false);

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
        setChaoxingStatus(FALLBACK_CHAOXING_STATUS);
      } else {
        setSettings(FALLBACK_SETTINGS);
        setSyncState(FALLBACK_SYNC_STATE);
        setChaoxingStatus(FALLBACK_CHAOXING_STATUS);
      }
      setInitialDataLoaded(true);
      return;
    }

    try {
      const [
        loadedSettings,
        loadedSyncState,
        loadedLogs,
        loadedTasks,
        loadedCourses,
        loadedChaoxingStatus,
      ] = await Promise.all([
        bridge.getSettings(),
        bridge.getSyncState(),
        bridge.listSyncLogs(50),
        bridge.listTasks(),
        bridge.listBilibiliCourses(true),
        bridge.getChaoxingStatus(),
      ]);
      setSettings(loadedSettings);
      setSyncState(loadedSyncState);
      setSyncLogs(loadedLogs);
      setTasks(loadedTasks);
      setBilibiliCourses(loadedCourses);
      setChaoxingStatus(loadedChaoxingStatus);
    } catch (err) {
      console.error('[WorkingTable] Failed to load initial data:', err);
    } finally {
      setInitialDataLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Splash launch gate + config sync (skipped in browser preview mode)
  useEffect(() => {
    const bridge = window.workingTable;
    if (!bridge) return;

    let cancelled = false;
    let fallbackTimer: number | null = null;
    const unsubDone = bridge.onSplashDone(() => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      setSplashGate('open');
    });

    void Promise.all([bridge.getSplashLaunchState(), bridge.getSplashConfig()])
      .then(([launchState, cfg]) => {
        if (cancelled) return;
        setSplashEnabled(cfg.enabled);
        if (launchState.active) {
          setSplashLaunchWasActive(true);
          setSplashGate((prev) => (prev === 'open' ? 'open' : 'waiting'));
          fallbackTimer = window.setTimeout(() => {
            setSplashGate('open');
          }, 15_000);
        } else {
          setSplashGate('open');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSplashGate('open');
        }
      });

    return () => {
      cancelled = true;
      unsubDone();
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, []);

  // Notify Electron main process once initial data + fonts + two rAF frames (or 150ms fallback) settle
  useEffect(() => {
    const bridge = window.workingTable;
    if (!bridge || !initialDataLoaded || rendererReadySentRef.current) return;

    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let fallbackTimer: number | null = null;

    const emitReady = () => {
      if (cancelled || rendererReadySentRef.current) return;
      rendererReadySentRef.current = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (raf1 !== null) {
        cancelAnimationFrame(raf1);
        raf1 = null;
      }
      if (raf2 !== null) {
        cancelAnimationFrame(raf2);
        raf2 = null;
      }
      bridge.notifyRendererReady(measureSplashAnchors());
    };

    const fontsReady =
      'fonts' in document
        ? Promise.race([
            document.fonts.ready.then(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
          ])
        : Promise.resolve();

    void fontsReady.then(() => {
      if (cancelled || rendererReadySentRef.current) return;
      fallbackTimer = window.setTimeout(emitReady, 150);
      raf1 = requestAnimationFrame(() => {
        raf1 = null;
        if (cancelled || rendererReadySentRef.current) return;
        raf2 = requestAnimationFrame(() => {
          raf2 = null;
          emitReady();
        });
      });
    });

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      if (raf1 !== null) {
        cancelAnimationFrame(raf1);
      }
      if (raf2 !== null) {
        cancelAnimationFrame(raf2);
      }
    };
  }, [initialDataLoaded]);

  useEffect(() => {
    if (!settings) return;
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings]);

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

    const unsubChaoxingProgress = bridge.onChaoxingSyncProgress((progress) => {
      setChaoxingSyncProgress(progress);
      if (progress.phase === 'done') {
        setChaoxingSyncing(false);
      } else {
        setChaoxingSyncing(true);
      }
    });

    const unsubChaoxingStatus = bridge.onChaoxingStatusChanged((nextStatus) => {
      setChaoxingStatus(nextStatus);
    });

    return () => {
      unsubState();
      unsubLog();
      unsubTasks();
      unsubBilibili();
      unsubChaoxingProgress();
      unsubChaoxingStatus();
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

  const handleToggleSplash = async (enabled: boolean) => {
    const bridge = window.workingTable;
    if (!bridge) {
      setSplashEnabled(enabled);
      return;
    }
    const next = await bridge.setSplashEnabled(enabled);
    setSplashEnabled(next.enabled);
  };

  const handleReplaySplash = async () => {
    const bridge = window.workingTable;
    if (!bridge) {
      const theme = settings?.theme ?? 'light';
      window.open(`./splash.html?preview=1&theme=${theme}`, '_blank', 'noopener,noreferrer');
      return;
    }
    setReplayingSplash(true);
    try {
      await bridge.replaySplash(measureSplashAnchors());
    } finally {
      setReplayingSplash(false);
    }
  };

  const handleOpenExternal = (url: string) => {
    const bridge = window.workingTable;
    if (bridge) {
      void bridge.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // Chaoxing account & desktop one-click sync handlers
  const handleSaveChaoxingAccount = async (
    input: SaveChaoxingAccountInput
  ): Promise<ChaoxingAccountStatus> => {
    const bridge = window.workingTable;
    if (!bridge) {
      throw new Error('请通过 Electron 桌面端保存加密凭据');
    }
    const updated = await bridge.saveChaoxingAccount(input);
    setChaoxingStatus(updated);
    return updated;
  };

  const handleClearChaoxingCredentials = async (): Promise<ChaoxingAccountStatus> => {
    const bridge = window.workingTable;
    if (!bridge) {
      return FALLBACK_CHAOXING_STATUS;
    }
    const updated = await bridge.clearChaoxingCredentials();
    setChaoxingStatus(updated);
    return updated;
  };

  const handleTestChaoxingLogin = async (
    input?: ChaoxingLoginTestInput
  ): Promise<ChaoxingLoginTestResult> => {
    const bridge = window.workingTable;
    if (!bridge) {
      return { ok: false, message: '请通过 Electron 桌面端测试学习通登录' };
    }
    return bridge.testChaoxingLogin(input);
  };

  const handleRefreshChaoxingCourses = useCallback(async () => {
    const bridge = window.workingTable;
    if (!bridge) {
      setCourseModalError('请通过 Electron 桌面端获取学习通课程');
      return;
    }
    setCourseModalLoading(true);
    setCourseModalError(null);
    try {
      const res = await bridge.fetchChaoxingCourses();
      setCourseModalCourses(res.courses);
      if (!res.ok && res.message) {
        setCourseModalError(res.message);
      } else if (res.message) {
        setCourseModalError(res.message);
      }
      const nextStatus = await bridge.getChaoxingStatus();
      setChaoxingStatus(nextStatus);
    } catch (err) {
      setCourseModalError(err instanceof Error ? err.message : '拉取课程列表失败');
    } finally {
      setCourseModalLoading(false);
    }
  }, []);

  const openChaoxingCoursesModal = useCallback(
    (mode: 'manage' | 'pick-and-sync') => {
      setCourseModalMode(mode);
      setCourseModalError(null);
      setCourseModalCourses(chaoxingStatus?.savedCourses ?? []);
      setCourseModalOpen(true);
      void handleRefreshChaoxingCourses();
    },
    [chaoxingStatus?.savedCourses, handleRefreshChaoxingCourses]
  );

  const handleSyncChaoxingNow = useCallback(
    async (overrideCourses?: ChaoxingCourseSummary[]): Promise<ChaoxingDesktopSyncResult> => {
      const bridge = window.workingTable;
      if (!bridge) {
        const res: ChaoxingDesktopSyncResult = {
          ok: false,
          message: '请通过 Electron 桌面端使用一键同步学习通作业',
          totalFetched: 0,
          inserted: 0,
          updated: 0,
          courseResults: [],
        };
        setChaoxingSyncNotice({ tone: 'warn', message: res.message });
        return res;
      }

      setChaoxingSyncing(true);
      setChaoxingSyncProgress({
        phase: 'logging_in',
        current: 0,
        total: overrideCourses?.length ?? chaoxingStatus?.selectedCourseKeys.length ?? 0,
        message: '正在连接学习通...',
      });
      try {
        const res = await bridge.syncChaoxingNow(overrideCourses);
        if (res.needsCredentials) {
          setChaoxingSyncNotice({
            tone: 'info',
            message: res.message,
            action: 'settings',
          });
          return res;
        }
        if (res.needsCourseSelection) {
          openChaoxingCoursesModal('pick-and-sync');
          return res;
        }
        if (res.totalFetched > 0 || res.ok) {
          await refreshTasks();
        }
        if (res.ok) {
          setChaoxingSyncNotice({
            tone: res.failedCount ? 'warn' : 'success',
            message: res.message,
            ...(res.failedCount ? { action: 'courses' as const } : {}),
          });
        } else {
          setChaoxingSyncNotice({
            tone: 'warn',
            message: res.message,
            action: res.rateLimited ? 'open-chaoxing' : 'courses',
          });
        }
        return res;
      } finally {
        setChaoxingSyncing(false);
        setChaoxingSyncProgress(null);
      }
    },
    [chaoxingStatus?.selectedCourseKeys.length, openChaoxingCoursesModal, refreshTasks]
  );

  const handleConfirmChaoxingCourses = async (
    selectedCourses: ChaoxingCourseSummary[],
    selectedKeys: string[],
    syncAfter: boolean
  ) => {
    const bridge = window.workingTable;
    if (!bridge) return;
    const updated = await bridge.saveChaoxingSelectedCourses(selectedKeys);
    setChaoxingStatus(updated);
    setCourseModalOpen(false);
    if (syncAfter && selectedCourses.length > 0) {
      await handleSyncChaoxingNow(selectedCourses);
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

  const handleDeleteCompletedTasks = async (): Promise<{ deletedCount: number }> => {
    const bridge = window.workingTable;
    if (!bridge) {
      if (import.meta.env.DEV) {
        let count = 0;
        setTasks((prev) => {
          count = prev.filter((t) => t.status === 'done').length;
          return prev.filter((t) => t.status !== 'done');
        });
        if (count > 0) {
          setChaoxingSyncNotice({
            tone: 'success',
            message: `已一键清理 ${count} 项已完成作业。`,
          });
        }
        return { deletedCount: count };
      }
      return { deletedCount: 0 };
    }

    const res = await bridge.deleteCompletedTasks();
    await refreshTasks();
    if (res.deletedCount > 0) {
      setChaoxingSyncNotice({
        tone: 'success',
        message: `已一键清理 ${res.deletedCount} 项已完成作业（后续同步学习通不会重复导入）。`,
      });
    }
    return res;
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

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        syncState={syncState}
        theme={settings?.theme ?? 'light'}
        onToggleTheme={() => void handleToggleTheme()}
        disableLogoEntrance={isElectron && (splashGate !== 'open' || splashLaunchWasActive)}
      />

      <main className="relative flex-1 min-w-0 h-full overflow-hidden flex flex-col">
        <Atmosphere />
        {isElectron && (
          <div className="wt-titlebar-drag relative z-10 shrink-0 h-8 w-full" aria-hidden="true" />
        )}
        <AnimatePresence mode="wait" initial={false}>
        {splashGate === 'open' && (
        <motion.div
          key={activeTab}
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className={`relative z-10 max-w-5xl w-full mx-auto flex-1 min-h-0 flex flex-col px-6 pb-5 lg:px-8 ${
            isElectron ? 'pt-2' : 'pt-7'
          }`}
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
              chaoxingStatus={chaoxingStatus}
              chaoxingSyncing={chaoxingSyncing}
              chaoxingSyncProgress={chaoxingSyncProgress}
              chaoxingSyncNotice={chaoxingSyncNotice}
              onDismissChaoxingNotice={() => setChaoxingSyncNotice(null)}
              onSyncChaoxingNow={() => void handleSyncChaoxingNow()}
              onManageChaoxingCourses={() => openChaoxingCoursesModal('manage')}
              onGoToSyncSettings={() => {
                setChaoxingSyncNotice(null);
                setActiveTab('sync');
              }}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onToggleTaskStatus={handleToggleTaskStatus}
              onDeleteTask={handleDeleteTask}
              onDeleteCompletedTasks={handleDeleteCompletedTasks}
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
              splashEnabled={splashEnabled}
              replayingSplash={replayingSplash}
              onToggleSync={(next) => void handleToggleSync(next)}
              onUpdatePort={handleUpdatePort}
              onRegenerateToken={handleRegenerateToken}
              onUpdateAdapters={handleUpdateAdapters}
              onToggleTheme={() => void handleToggleTheme()}
              onToggleSplash={(next) => void handleToggleSplash(next)}
              onReplaySplash={() => void handleReplaySplash()}
              chaoxingStatus={chaoxingStatus}
              chaoxingSyncing={chaoxingSyncing}
              chaoxingSyncProgress={chaoxingSyncProgress}
              onSaveChaoxingAccount={handleSaveChaoxingAccount}
              onClearChaoxingCredentials={handleClearChaoxingCredentials}
              onTestChaoxingLogin={handleTestChaoxingLogin}
              onOpenChaoxingCourses={() => openChaoxingCoursesModal('manage')}
              onSyncChaoxingNow={() => handleSyncChaoxingNow()}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </motion.div>
        )}
        </AnimatePresence>
      </main>

      <ChaoxingCoursesModal
        open={courseModalOpen}
        mode={courseModalMode}
        courses={courseModalCourses}
        initialSelectedKeys={chaoxingStatus?.selectedCourseKeys ?? []}
        loading={courseModalLoading}
        syncing={chaoxingSyncing}
        error={courseModalError}
        onClose={() => setCourseModalOpen(false)}
        onRefreshCourses={handleRefreshChaoxingCourses}
        onConfirm={handleConfirmChaoxingCourses}
      />
    </div>
  );
};
