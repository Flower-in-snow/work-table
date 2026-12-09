import React, { useEffect, useState } from 'react';
import { Link2, ListPlus, Loader2, X } from 'lucide-react';
import {
  formatStudyDuration,
  type BilibiliCourseInput,
  type ParsedBilibiliPreview,
} from '@workingtable/shared';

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

  if (!open) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div
        data-polish-slot="modal-bilibili-import"
        className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">添加 B 站网课</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="inline-flex rounded-xl bg-[var(--bg-muted)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('url');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium ${
                mode === 'url'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" /> 链接解析导入
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium ${
                mode === 'manual'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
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
                  placeholder="粘贴 B 站视频链接、b23.tv 短链或 BV 号..."
                  className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => void handleParse()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {parsing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {parsing ? '解析中...' : '解析链接'}
                </button>
              </div>

              {selectedCourse && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-4 space-y-3">
                  {preview?.collection && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="scope"
                          checked={importScope === 'collection'}
                          onChange={() => setImportScope('collection')}
                        />
                        导入完整合集（{preview.collection.episodes.length} 集）
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="scope"
                          checked={importScope === 'primary'}
                          onChange={() => setImportScope('primary')}
                        />
                        仅导入当前视频（{preview.primary.episodes.length} 集）
                      </label>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {selectedCourse.title}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      UP 主：{selectedCourse.upName} · 共 {selectedCourse.episodes.length} 集 · 总时长{' '}
                      {formatStudyDuration(
                        selectedCourse.episodes.reduce((s, e) => s + e.durationSec, 0)
                      )}
                    </div>
                  </div>

                  <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)]">
                    {selectedCourse.episodes.map((ep, idx) => (
                      <div
                        key={`${ep.bvid}-${ep.pageNumber}-${idx}`}
                        className="px-3 py-1.5 flex items-center justify-between text-xs"
                      >
                        <span className="truncate text-[var(--text-primary)]">
                          #{idx + 1} {ep.title}
                        </span>
                        <span className="text-[var(--text-muted)] shrink-0 ml-2">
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
                      className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {saving ? '导入中...' : '确认导入面板'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleManualImport(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    BV 号 *
                  </label>
                  <input
                    type="text"
                    value={manualBvid}
                    onChange={(e) => setManualBvid(e.target.value)}
                    placeholder="BV1xx411c7mD"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm font-mono text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    UP 主名称
                  </label>
                  <input
                    type="text"
                    value={manualUp}
                    onChange={(e) => setManualUp(e.target.value)}
                    placeholder="例如：黑马程序员"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  网课标题 *
                </label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="例如：操作系统精讲"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  分集列表（每行格式：分集标题 | 时长分钟数）
                </label>
                <textarea
                  rows={5}
                  value={manualEpisodesText}
                  onChange={(e) => setManualEpisodesText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono text-[var(--text-primary)]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? '保存中...' : '保存网课'}
                </button>
              </div>
            </form>
          )}

          {error && <div className="text-xs text-rose-500">{error}</div>}
        </div>
      </div>
    </div>
  );
};
