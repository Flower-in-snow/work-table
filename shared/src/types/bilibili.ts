export type BilibiliCourseType = 'multi_p' | 'collection' | 'single';

export interface BilibiliEpisode {
  id: string;
  courseId: string;
  bvid: string;
  pageNumber: number;
  sortOrder: number;
  title: string;
  durationSec: number;
  watchedSec: number;
  completed: boolean;
  lastWatchedAt: string | null;
}

export interface BilibiliEpisodeInput {
  bvid: string;
  pageNumber: number;
  sortOrder?: number;
  title: string;
  durationSec: number;
  watchedSec?: number;
  completed?: boolean;
}

export interface BilibiliCourseInput {
  bvid: string;
  title: string;
  upName: string;
  coverUrl?: string | null;
  courseType?: BilibiliCourseType;
  episodes: BilibiliEpisodeInput[];
}

export interface ParsedBilibiliPreview {
  primary: BilibiliCourseInput;
  collection?: BilibiliCourseInput | null;
}

export interface BilibiliCourse {
  id: string;
  bvid: string;
  title: string;
  upName: string;
  coverUrl: string | null;
  courseType: BilibiliCourseType;
  totalDurationSec: number;
  archived: boolean;
  episodes: BilibiliEpisode[];
  createdAt: string;
  updatedAt: string;
}

export interface BilibiliProgressPayload {
  bvid: string;
  pageNumber: number;
  watchedSec: number;
  durationSec: number;
  title?: string;
}

export interface BilibiliWhitelistResponse {
  ok: true;
  bvids: string[];
}
