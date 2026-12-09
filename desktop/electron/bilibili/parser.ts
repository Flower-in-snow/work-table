import type {
  BilibiliCourseInput,
  BilibiliEpisodeInput,
  ParsedBilibiliPreview,
} from '@workingtable/shared';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface BilibiliApiPage {
  page: number;
  part: string;
  duration: number;
}

export interface BilibiliApiSeasonEpisode {
  bvid: string;
  title?: string;
  arc?: {
    title?: string;
    duration?: number;
  };
  page?: {
    page?: number;
    duration?: number;
  };
}

export interface BilibiliApiSeasonSection {
  title?: string;
  episodes?: BilibiliApiSeasonEpisode[];
}

export interface BilibiliApiViewData {
  bvid: string;
  title: string;
  pic?: string;
  duration?: number;
  owner?: {
    name?: string;
  };
  pages?: BilibiliApiPage[];
  ugc_season?: {
    title?: string;
    cover?: string;
    sections?: BilibiliApiSeasonSection[];
  };
}

function normalizeImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('http://')) return `https://${url.slice('http://'.length)}`;
  return url;
}

export function extractBvidFromInput(rawInput: string): string | null {
  const match = rawInput.match(/\b(BV[0-9A-Za-z]{10})\b/);
  if (match) return match[1];
  const looseMatch = rawInput.match(/(BV[0-9A-Za-z]{10})/);
  return looseMatch ? looseMatch[1] : null;
}

export async function resolveShortUrl(rawInput: string): Promise<string> {
  const trimmed = rawInput.trim();
  if (!trimmed.includes('b23.tv/')) {
    return trimmed;
  }
  const urlMatch = trimmed.match(/https?:\/\/b23\.tv\/[0-9A-Za-z]+/);
  const targetUrl = urlMatch ? urlMatch[0] : trimmed;

  const res = await fetch(targetUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(10000),
  });
  return res.url || trimmed;
}

export function parseBilibiliViewResponse(data: BilibiliApiViewData): ParsedBilibiliPreview {
  const upName = data.owner?.name?.trim() || '未知 UP 主';
  const coverUrl = normalizeImageUrl(data.pic);
  const pages = Array.isArray(data.pages) ? data.pages : [];

  const primaryEpisodes: BilibiliEpisodeInput[] =
    pages.length > 0
      ? pages.map((p, idx) => ({
          bvid: data.bvid,
          pageNumber: p.page || idx + 1,
          sortOrder: idx + 1,
          title: p.part?.trim() || data.title || `P${idx + 1}`,
          durationSec: Math.max(0, Math.round(p.duration || data.duration || 0)),
        }))
      : [
          {
            bvid: data.bvid,
            pageNumber: 1,
            sortOrder: 1,
            title: data.title || data.bvid,
            durationSec: Math.max(0, Math.round(data.duration || 0)),
          },
        ];

  const primary: BilibiliCourseInput = {
    bvid: data.bvid,
    title: data.title || data.bvid,
    upName,
    coverUrl,
    courseType: primaryEpisodes.length > 1 ? 'multi_p' : 'single',
    episodes: primaryEpisodes,
  };

  let collection: BilibiliCourseInput | null = null;
  const sections = data.ugc_season?.sections;
  if (Array.isArray(sections) && sections.length > 0) {
    const flattened: BilibiliEpisodeInput[] = [];
    for (const section of sections) {
      const eps = Array.isArray(section.episodes) ? section.episodes : [];
      for (const ep of eps) {
        if (!ep.bvid) continue;
        flattened.push({
          bvid: ep.bvid,
          pageNumber: ep.page?.page ?? 1,
          sortOrder: flattened.length + 1,
          title: ep.title?.trim() || ep.arc?.title?.trim() || `第 ${flattened.length + 1} 集`,
          durationSec: Math.max(0, Math.round(ep.arc?.duration ?? ep.page?.duration ?? 0)),
        });
      }
    }

    if (flattened.length > 1) {
      collection = {
        bvid: data.bvid,
        title: data.ugc_season?.title?.trim() || data.title || data.bvid,
        upName,
        coverUrl: normalizeImageUrl(data.ugc_season?.cover) ?? coverUrl,
        courseType: 'collection',
        episodes: flattened,
      };
    }
  }

  return { primary, collection };
}

export async function fetchBilibiliCoursePreview(
  rawInput: string
): Promise<ParsedBilibiliPreview> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('请输入 B 站视频链接或 BV 号');
  }

  const resolved = await resolveShortUrl(trimmed);
  const bvid = extractBvidFromInput(resolved);
  if (!bvid) {
    throw new Error('未识别到有效的 B 站 BV 号，请检查链接格式');
  }

  const apiUrl = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
  const res = await fetch(apiUrl, {
    method: 'GET',
    headers: {
      'User-Agent': USER_AGENT,
      Referer: 'https://www.bilibili.com',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`B 站接口请求失败 (HTTP ${res.status})`);
  }

  const json = (await res.json()) as {
    code: number;
    message?: string;
    data?: BilibiliApiViewData;
  };

  if (json.code !== 0 || !json.data) {
    throw new Error(json.message || `B 站视频解析失败 (code: ${json.code})`);
  }

  return parseBilibiliViewResponse(json.data);
}
