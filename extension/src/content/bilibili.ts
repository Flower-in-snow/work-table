import type { BilibiliProgressPayload } from '@workingtable/shared';

let whitelistSet = new Set<string>();
let lastReportedAt = 0;
let lastHref = '';
let attachedVideo: HTMLVideoElement | null = null;

function parseBilibiliLocation(): { bvid: string; pageNumber: number } | null {
  const bvidMatch = window.location.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/);
  if (!bvidMatch) return null;
  const pRaw = new URLSearchParams(window.location.search).get('p');
  const pNum = pRaw ? Number(pRaw) : 1;
  return {
    bvid: bvidMatch[1],
    pageNumber: Number.isInteger(pNum) && pNum >= 1 ? pNum : 1,
  };
}

function refreshWhitelist(): Promise<void> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: 'GET_BILIBILI_WHITELIST' },
      (res?: { ok?: boolean; bvids?: string[] }) => {
        if (res?.ok && Array.isArray(res.bvids)) {
          whitelistSet = new Set(res.bvids);
        }
        resolve();
      }
    );
  });
}

function reportProgress(force = false): void {
  const loc = parseBilibiliLocation();
  if (!loc || !whitelistSet.has(loc.bvid)) return;

  const video = document.querySelector<HTMLVideoElement>('video');
  if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;

  const now = Date.now();
  if (!force && now - lastReportedAt < 10000) return;
  lastReportedAt = now;

  const titleEl = document.querySelector('h1.video-title, h1');
  const payload: BilibiliProgressPayload = {
    bvid: loc.bvid,
    pageNumber: loc.pageNumber,
    watchedSec: Math.floor(video.currentTime),
    durationSec: Math.floor(video.duration),
    title: titleEl?.textContent?.trim(),
  };

  chrome.runtime.sendMessage({ type: 'REPORT_BILIBILI_PROGRESS', payload });
}

function attachVideoListeners(): void {
  const video = document.querySelector<HTMLVideoElement>('video');
  if (!video || video === attachedVideo) return;
  attachedVideo = video;

  video.addEventListener('timeupdate', () => reportProgress(false));
  video.addEventListener('pause', () => reportProgress(true));
  video.addEventListener('ended', () => reportProgress(true));
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    reportProgress(true);
  }
});

chrome.runtime.onMessage.addListener((msg: { type?: string }) => {
  if (msg?.type === 'WHITELIST_UPDATED') {
    void refreshWhitelist().then(() => reportProgress(true));
  }
});

async function init(): Promise<void> {
  lastHref = window.location.href;
  await refreshWhitelist();
  attachVideoListeners();

  window.setInterval(() => {
    attachVideoListeners();
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      lastReportedAt = 0;
      void refreshWhitelist();
    }
  }, 1500);
}

void init();
