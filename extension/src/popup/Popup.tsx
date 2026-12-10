import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SYNC_PORT,
  type BilibiliCourse,
  type ChaoxingCourseSummary,
} from '@workingtable/shared';
import { SITE_ADAPTERS } from '../adapters/types.js';
import type { HealthCheckResult } from '../client/syncClient.js';

type ActiveTabScan =
  | {
      ok: boolean;
      site: 'chaoxing';
      url: string;
      courses?: ChaoxingCourseSummary[];
      hasWorkPage?: boolean;
      selectedKeys?: string[] | null;
      message?: string;
    }
  | {
      ok: true;
      site: 'bilibili';
      url: string;
      bvid: string;
      pageNumber: number;
      inWhitelist: boolean;
    }
  | {
      ok: true;
      site: 'other';
      url: string;
    };

interface ChaoxingSyncResponse {
  ok: boolean;
  message?: string;
  totalFetched?: number;
  inserted?: number;
  updated?: number;
  courseResults?: Array<{ courseName: string; count: number; error?: string }>;
}

function getCourseKey(c: ChaoxingCourseSummary): string {
  return `${c.courseId}_${c.clazzId}`;
}

const PopupLogoMark: React.FC = () => (
  <svg
    width="28"
    height="28"
    viewBox="0 0 64 64"
    className="logo-mark"
    role="img"
    aria-label="WorkingTable"
  >
    <rect width="64" height="64" rx="16" fill="#D97757" />
    <g fill="none" stroke="#FBF5EC" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 23.5c6.5-3.2 13.5-3.2 21 0.8V47c-7.5-3.8-14.5-3.8-21-0.6Z" />
      <path d="M32 24.3c7.5-4 14.5-4 21-0.8v22.9c-6.5-3.2-13.5-3.2-21 0.6" />
      <path d="M17 31.5c3.2-1 6.4-0.8 9.5 0.4M17 37c3.2-1 6.4-0.8 9.5 0.4" strokeWidth="2.2" opacity="0.7" />
      <path d="M36 37.6c1.4-1.5 2.6 0.4 3.8-0.9" strokeWidth="2.2" />
    </g>
    <g strokeLinejoin="round">
      <path
        d="M41.6 34.4 L46.4 30 L56 13.6 L51.2 10.8 L41.6 27.2 Z"
        fill="#FBF5EC"
        stroke="#D97757"
        strokeWidth="3.4"
      />
      <path d="M41.6 34.4 L46.4 30 L56 13.6 L51.2 10.8 L41.6 27.2 Z" fill="#FBF5EC" />
      <path d="M46.4 30 L41.6 27.2" stroke="#D97757" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  </svg>
);

export const Popup: React.FC = () => {
  const [port, setPort] = useState(String(DEFAULT_SYNC_PORT));
  const [token, setToken] = useState('');
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [scan, setScan] = useState<ActiveTabScan | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<ChaoxingSyncResponse | null>(null);

  const runHealthCheck = useCallback(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage(
      { type: 'CHECK_HEALTH' },
      (res?: { health?: HealthCheckResult }) => {
        if (res?.health) {
          setHealth(res.health);
          if (res.health.status === 'unauthorized') {
            setShowSettings(true);
          }
        }
      }
    );
  }, []);

  const scanActiveTab = useCallback(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage({ type: 'SCAN_ACTIVE_TAB' }, (res?: ActiveTabScan) => {
      if (!res) return;
      setScan(res);
      if (res.site === 'chaoxing' && Array.isArray(res.courses)) {
        const allKeys = res.courses.map(getCourseKey);
        if (Array.isArray(res.selectedKeys) && res.selectedKeys.length > 0) {
          const validStored = res.selectedKeys.filter((k) => allKeys.includes(k));
          setSelectedKeys(
            new Set(validStored.length > 0 ? validStored : allKeys)
          );
        } else {
          setSelectedKeys(new Set(allKeys));
        }
      }
    });
  }, []);

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage(
      { type: 'GET_CONFIG' },
      (res?: { config?: { port: number; token: string } }) => {
        if (res?.config) {
          setPort(String(res.config.port));
          setToken(res.config.token);
          if (!res.config.token.trim()) {
            setShowSettings(true);
          }
          runHealthCheck();
          scanActiveTab();
        }
      }
    );

    const listener = (msg: {
      type?: string;
      current?: number;
      total?: number;
      courseName?: string;
    }) => {
      if (msg?.type === 'CHAOXING_SYNC_PROGRESS') {
        setProgressText(`正在拉取 (${msg.current}/${msg.total})：${msg.courseName}`);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [runHealthCheck, scanActiveTab]);

  const chaoxingCourses = useMemo(
    () => (scan?.site === 'chaoxing' && Array.isArray(scan.courses) ? scan.courses : []),
    [scan]
  );

  const selectedCourses = useMemo(
    () => chaoxingCourses.filter((c) => selectedKeys.has(getCourseKey(c))),
    [chaoxingCourses, selectedKeys]
  );

  const persistSelectedKeys = (nextSet: Set<string>) => {
    chrome.runtime.sendMessage({
      type: 'SAVE_SELECTED_CHAOXING_COURSES',
      keys: Array.from(nextSet),
    });
  };

  const toggleCourse = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      persistSelectedKeys(next);
      return next;
    });
  };

  const handleSelectAll = () => {
    const next = new Set(chaoxingCourses.map(getCourseKey));
    setSelectedKeys(next);
    persistSelectedKeys(next);
  };

  const handleSelectNone = () => {
    const next = new Set<string>();
    setSelectedKeys(next);
    persistSelectedKeys(next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPort = Number(port.trim());
    if (!Number.isInteger(parsedPort) || parsedPort < 1024 || parsedPort > 65535) {
      setNotice('端口号需为 1024 - 65535 的整数');
      return;
    }
    setBusy(true);
    chrome.runtime.sendMessage(
      { type: 'SAVE_CONFIG', config: { port: parsedPort, token } },
      () => {
        setBusy(false);
        setNotice('配置已保存');
        setShowSettings(false);
        runHealthCheck();
        scanActiveTab();
      }
    );
  };

  const handleSyncChaoxing = () => {
    if (selectedCourses.length === 0) {
      setNotice('请至少勾选 1 门要同步作业的课程');
      return;
    }
    setBusy(true);
    setNotice(null);
    setSyncResult(null);
    setProgressText(`准备拉取 ${selectedCourses.length} 门课程...`);

    chrome.runtime.sendMessage(
      { type: 'SYNC_CHAOXING_COURSES', courses: selectedCourses },
      (res?: ChaoxingSyncResponse) => {
        setBusy(false);
        setProgressText(null);
        if (!res) {
          setNotice('同步失败：未收到后台响应');
          return;
        }
        setSyncResult(res);
        if (res.ok) {
          setNotice(
            `学习通同步完成：共拉取 ${res.totalFetched ?? 0} 条作业（新增 ${
              res.inserted ?? 0
            }，更新 ${res.updated ?? 0}），已按 DDL 排序写入面板。`
          );
        } else {
          setNotice(res.message ?? '同步失败');
        }
      }
    );
  };

  const handleSyncCurrentWorkPage = () => {
    setBusy(true);
    setNotice(null);
    chrome.runtime.sendMessage(
      { type: 'SYNC_CURRENT_CHAOXING_WORK_PAGE' },
      (res?: ChaoxingSyncResponse) => {
        setBusy(false);
        if (res?.ok) {
          setNotice(
            `当前作业页同步完成：拉取 ${res.totalFetched ?? 0} 条（新增 ${
              res.inserted ?? 0
            }，更新 ${res.updated ?? 0}）`
          );
        } else {
          setNotice(res?.message ?? '当前页同步失败');
        }
      }
    );
  };

  const handleImportBilibili = () => {
    if (scan?.site !== 'bilibili') return;
    setBusy(true);
    setNotice(null);
    chrome.runtime.sendMessage(
      { type: 'IMPORT_BILIBILI_URL', url: scan.url, preferCollection: true },
      (res?: { ok: boolean; course?: BilibiliCourse; message?: string }) => {
        setBusy(false);
        if (res?.ok && res.course) {
          setNotice(
            `已加入网课「${res.course.title}」（共 ${res.course.episodes.length} 集），将自动追踪进度！`
          );
          scanActiveTab();
        } else {
          setNotice(res?.message ?? '加入网课失败');
        }
      }
    );
  };

  const handleTestPing = () => {
    setBusy(true);
    chrome.runtime.sendMessage(
      { type: 'SEND_PING', message: '来自 Chrome/Edge 扩展的测试同步' },
      (res?: { ok: boolean; message?: string }) => {
        setBusy(false);
        setNotice(res?.ok ? '测试同步已写入桌面端日志！' : res?.message ?? '发送失败');
        runHealthCheck();
      }
    );
  };

  const badgeClass =
    health?.status === 'connected'
      ? 'badge badge-ok'
      : health?.status === 'unauthorized'
        ? 'badge badge-warn'
        : 'badge badge-off';

  const badgeText =
    health?.status === 'connected'
      ? '已连接'
      : health?.status === 'unauthorized'
        ? 'Token 错误'
        : '未连接';

  return (
    <div className="popup-container">
      {/* Header */}
      <div className="card header">
        <div className="title-group">
          <PopupLogoMark />
          <div>
            <div className="title">WorkingTable Sync</div>
            <div className="subtitle">学习通作业 · B 站网课同步</div>
          </div>
        </div>
        <div className="header-actions">
          <span className={badgeClass}>{badgeText}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSettings((v) => !v)}
          >
            {showSettings ? '收起' : '设置'}
          </button>
        </div>
      </div>

      {/* Collapsible Connection Config */}
      {showSettings && (
        <form className="card" onSubmit={handleSave}>
          <div className="field">
            <label htmlFor="wt-port">本地服务端口</label>
            <input
              id="wt-port"
              type="number"
              min={1024}
              max={65535}
              value={port}
              onChange={(e) => setPort(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="wt-token">桌面端鉴权 Token</label>
            <input
              id="wt-token"
              type="password"
              placeholder="从桌面端「同步与设置」复制粘贴"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-primary btn-flex" disabled={busy}>
              保存配置
            </button>
            <button type="button" className="btn btn-flex" disabled={busy} onClick={runHealthCheck}>
              测试连接
            </button>
          </div>
        </form>
      )}

      {/* Chaoxing Course Selector & Sync Panel */}
      {scan?.site === 'chaoxing' && (
        <div className="card">
          <div className="section-head">
            <div>
              <div className="title">学习通课程列表 ({chaoxingCourses.length} 门)</div>
              <div className="subtitle">勾选需要同步作业到 DDL 面板的课程</div>
            </div>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={scanActiveTab}>
              重新扫描
            </button>
          </div>

          {chaoxingCourses.length > 0 ? (
            <>
              <div className="btn-row course-toolbar">
                <button type="button" className="btn btn-sm" onClick={handleSelectAll}>
                  全选
                </button>
                <button type="button" className="btn btn-sm" onClick={handleSelectNone}>
                  全不选
                </button>
                <span className="subtitle selected-count">
                  已选 {selectedCourses.length} 门
                </span>
              </div>

              <div className="course-list wt-scroll">
                {chaoxingCourses.map((course) => {
                  const key = getCourseKey(course);
                  const checked = selectedKeys.has(key);
                  return (
                    <label key={key} className="course-item">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCourse(key)}
                        className="course-checkbox"
                      />
                      <div className="course-body">
                        <div className="course-name">{course.courseName}</div>
                        <div className="course-meta">
                          {[course.teacherName, course.openTime].filter(Boolean).join(' · ') ||
                            `课程 ID: ${course.courseId}`}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy || selectedCourses.length === 0}
                onClick={handleSyncChaoxing}
              >
                {busy
                  ? progressText ?? '同步中...'
                  : `同步所选课程作业 (${selectedCourses.length} 门)`}
              </button>
            </>
          ) : (
            <div className="notice">
              未在当前标签页检测到课程卡片。请停留在学习通「课程列表」页点击「重新扫描」，或直接进入某门课的作业列表页。
            </div>
          )}

          {scan.hasWorkPage && (
            <button
              type="button"
              className="btn btn-full"
              style={{ marginTop: 8 }}
              disabled={busy}
              onClick={handleSyncCurrentWorkPage}
            >
              同步当前打开的作业页
            </button>
          )}

          {syncResult?.courseResults &&
            syncResult.courseResults.some((r) => r.error) && (
              <div className="notice notice-warn">
                {syncResult.courseResults
                  .filter((r) => r.error)
                  .map((r) => `${r.courseName}: ${r.error}`)
                  .join('；')}
              </div>
            )}
        </div>
      )}

      {/* Bilibili One-Click Whitelist Panel */}
      {scan?.site === 'bilibili' && (
        <div className="card">
          <div className="section-head">
            <div>
              <div className="title">B 站视频页 ({scan.bvid} · P{scan.pageNumber})</div>
              <div className="subtitle">
                {scan.inWhitelist
                  ? '已在网课白名单中，播放进度将自动回传面板'
                  : '未加入网课清单（普通刷视频不会打扰面板）'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-full"
            disabled={busy}
            onClick={handleImportBilibili}
          >
            {scan.inWhitelist ? '刷新/重新同步此网课目录' : '一键加入网课并开启进度追踪'}
          </button>
        </div>
      )}

      {/* Fallback / General Panel */}
      {(!scan || scan.site === 'other') && (
        <div className="card">
          <div className="title" style={{ marginBottom: 4 }}>
            当前页面暂无需采集平台
          </div>
          <div className="subtitle" style={{ marginBottom: 10 }}>
            打开学习通「课程列表」可勾选课程批量同步作业；打开 B 站视频页可一键加入网课追踪。
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-flex" disabled={busy} onClick={runHealthCheck}>
              测试连接
            </button>
            <button type="button" className="btn btn-primary btn-flex" disabled={busy} onClick={handleTestPing}>
              发送测试同步
            </button>
          </div>
        </div>
      )}

      {(notice || (health && health.status !== 'connected')) && (
        <div className="notice">
          {notice ?? (health && health.status !== 'connected' ? health.message : '')}
        </div>
      )}

      {/* Adapter Registry Pills */}
      <div className="card">
        <div className="eyebrow">已注册平台适配器</div>
        <div className="adapters">
          {SITE_ADAPTERS.map((adapter) => (
            <span key={adapter.id} className="adapter-pill">
              {adapter.label} · {adapter.phase === 'v1' ? 'v1' : '预留'}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
