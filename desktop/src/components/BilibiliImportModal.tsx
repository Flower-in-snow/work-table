import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link2, ListPlus, Loader2, X } from 'lucide-react';
import {
  formatStudyDuration,
  type BilibiliCourseInput,
  type ParsedBilibiliPreview,
} from '@workingtable/shared';
import { EASE_GENTLE } from './Motion.js';

interface BilibiliImportModalProps {
  open: boolean;
  initialUrl?: string;
  initialMode?: 'url' | 'manual';
  onClose: () => void;
  onParseUrl: (rawInput: string) => Promise<ParsedBilibiliPreview>;
  onImportCourse: (input: BilibiliCourseInput) => Promise<void>;
}

export const BilibiliImportModal: React.FC<BilibiliImportModalProps> = ({
  open,
  initialUrl = '',
  initialMode = 'url',
  onClose,
  onParseUrl,
  onImportCourse,
}) => {
  const [mode, setMode] = useState<'url' | 'manual'>(initialMode);
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState<ParsedBilibiliPreview | null>(null);
  const [importScope, setImportScope] = useState<'collection' | 'primary'>('collection');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual fallback fields
  const [manualBvid, setManualBvid] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualUp, setManualUp] = useState('');
  const [manualEpisodesText, setManualEpisodesText] = useState('第1讲 导论 | 30\n第2讲 核心概念 | 45');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setUrlInput(initialUrl);
    setPreview(null);
    setImportScope('collection');
    setError(null);
    setParsing(false);
    setSaving(false);
  }, [open, initialUrl, initialMode]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleParse = async () => {
    if (!urlInput.trim()) {
      setError('请输入 B 站视频链接或 BV 号');
      return;
    }
    setParsing(true);
    setError(null);
    setPreview(null);
    try {
      const res = await onParseUrl(urlInput.trim());
      setPreview(res);
      setImportScope(res.collection ? 'collection' : 'primary');
    } catch (err) {
      setError(err instanceof Error ? err.message : '链接解析失败，可切换到手动录入');
    } finally {
      setParsing(false);
    }
  };

  const selectedCourse: BilibiliCourseInput | null = preview
    ? importScope === 'collection' && preview.collection
      ? preview.collection
      : preview.primary
    : null;

  const handleConfirmUrlImport = async () => {
    if (!selectedCourse) return;
    setSaving(true);
    setError(null);
    try {
      await onImportCourse(selectedCourse);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSaving(false);
    }
  };

  const handleManualImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const bvidMatch = manualBvid.trim().match(/BV[0-9A-Za-z]{10}/);
    if (!bvidMatch) {
      setError('请输入有效的 12 位 BV 号（例如 BV1xx411c7mD）');
      return;
    }
    if (!manualTitle.trim()) {
      setError('请输入网课标题');
      return;
    }

    const lines = manualEpisodesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setError('请至少填写一集分集');
      return;
    }

    const bvid = bvidMatch[0];
    const episodes = lines.map((line, idx) => {
      const [rawName, rawMins] = line.split('|').map((s) => s.trim());
      const mins = Number(rawMins);
      const durationSec = Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : 1800;
      return {
        bvid,
        pageNumber: idx + 1,
        sortOrder: idx + 1,
        title: rawName || `第 ${idx + 1} 集`,
        durationSec,
      };
    });

    setSaving(true);
    setError(null);
    try {
      await onImportCourse({
        bvid,
        title: manualTitle.trim(),
        upName: manualUp.trim() || '未知 UP 主',
        courseType: episodes.length > 1 ? 'multi_p' : 'single',
        episodes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="bilibili-import-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE_GENTLE }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 backdrop-blur-[3px] p-4"
        >
          <motion.div
            key="bilibili-import-dialog"
            data-polish-slot="modal-bilibili-import"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.2, ease: EASE_GENTLE } }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--shadow-pop)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <h2 className="wt-title text-lg">添加 B 站网课</h2>
              <button
                type="button"
                onClick={onClose}
                className="wt-icon-btn"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto wt-scroll">
              <div className="wt-seg">
                <button
                  type="button"
                  data-active={mode === 'url'}
                  onClick={() => {
                    setMode('url');
                    setError(null);
                  }}
                  className="wt-seg-item"
                >
                  <Link2 className="w-3.5 h-3.5" /> 链接解析导入
                </button>
                <button
                  type="button"
                  data-active={mode === 'manual'}
                  onClick={() => {
                    setMode('manual');
                    setError(null);
                  }}
                  className="wt-seg-item"
                >
                  <ListPlus className="w-3.5 h-3.5" /> 手动添加网课
                </button>
              </div>

              {mode === 'url' ? (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleParse();
                        }
                      }}
                      placeholder="粘贴 B 站视频链接、b23.tv 短链或 BV 号..."
                      className="wt-input !text-sm !py-2 flex-1"
                    />
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={() => void handleParse()}
                      className="wt-btn-primary shrink-0"
                    >
                      {parsing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {parsing ? '解析中...' : '解析链接'}
                    </button>
                  </div>

                  {selectedCourse && (
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
                      {preview?.collection && (
                        <div className="flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="scope"
                              checked={importScope === 'collection'}
                              onChange={() => setImportScope('collection')}
                              className="accent-[var(--accent-strong)]"
                            />
                            导入完整合集（<span className="tabular-nums">{preview.collection.episodes.length}</span> 集）
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="scope"
                              checked={importScope === 'primary'}
                              onChange={() => setImportScope('primary')}
                              className="accent-[var(--accent-strong)]"
                            />
                            仅导入当前视频（<span className="tabular-nums">{preview.primary.episodes.length}</span> 集）
                          </label>
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="wt-title text-[16px] leading-snug">
                          {selectedCourse.title}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] tabular-nums">
                          UP 主：{selectedCourse.upName} · 共 {selectedCourse.episodes.length} 集 · 总时长{' '}
                          {formatStudyDuration(
                            selectedCourse.episodes.reduce((s, e) => s + e.durationSec, 0)
                          )}
                        </div>
                      </div>

                      <div className="max-h-40 overflow-y-auto wt-scroll rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)]">
                        {selectedCourse.episodes.map((ep, idx) => (
                          <div
                            key={`${ep.bvid}-${ep.pageNumber}-${idx}`}
                            className="px-3 py-1.5 flex items-center justify-between text-xs hover:bg-[var(--bg-muted)]/50 transition-colors"
                          >
                            <span className="truncate text-[var(--text-primary)]">
                              <span className="font-mono text-[11px] text-[var(--text-muted)] mr-1.5 tabular-nums">
                                #{idx + 1}
                              </span>
                              {ep.title}
                            </span>
                            <span className="text-[var(--text-muted)] tabular-nums shrink-0 ml-2">
                              {formatStudyDuration(ep.durationSec)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleConfirmUrlImport()}
                          className="wt-btn-primary"
                        >
                          {saving ? '导入中...' : '确认导入面板'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={(e) => void handleManualImport(e)} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        BV 号 *
                      </label>
                      <input
                        type="text"
                        value={manualBvid}
                        onChange={(e) => setManualBvid(e.target.value)}
                        placeholder="BV1xx411c7mD"
                        className="wt-input !text-sm !py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        UP 主名称
                      </label>
                      <input
                        type="text"
                        value={manualUp}
                        onChange={(e) => setManualUp(e.target.value)}
                        placeholder="例如：黑马程序员"
                        className="wt-input !text-sm !py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      网课标题 *
                    </label>
                    <input
                      type="text"
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder="例如：操作系统精讲"
                      className="wt-input !text-sm !py-2"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      分集列表（每行格式：分集标题 | 时长分钟数）
                    </label>
                    <textarea
                      rows={5}
                      value={manualEpisodesText}
                      onChange={(e) => setManualEpisodesText(e.target.value)}
                      className="wt-input font-mono wt-scroll"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={onClose}
                      className="wt-btn-secondary"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="wt-btn-primary"
                    >
                      {saving ? '保存中...' : '保存网课'}
                    </button>
                  </div>
                </form>
              )}

              {error && (
                <div className="rounded-xl bg-brick-50 dark:bg-brick-500/10 px-3 py-2 text-xs text-brick-600 dark:text-brick-300">
                  {error}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
