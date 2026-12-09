import { describe, expect, it } from 'vitest';
import { buildBilibiliResumeUrl } from '@workingtable/shared';
import {
  extractBvidFromInput,
  parseBilibiliViewResponse,
} from '../electron/bilibili/parser.js';

describe('Bilibili URL & metadata parser', () => {
  it('extracts BV IDs from raw BV strings and bilibili URLs', () => {
    expect(extractBvidFromInput('BV1xx411c7mD')).toBe('BV1xx411c7mD');
    expect(
      extractBvidFromInput('https://www.bilibili.com/video/BV1GJ411x7h7/?p=3&t=120')
    ).toBe('BV1GJ411x7h7');
    expect(extractBvidFromInput('https://bilibili.com/video/BV1ab411c7DE')).toBe(
      'BV1ab411c7DE'
    );
    expect(extractBvidFromInput('not a bilibili link')).toBeNull();
  });

  it('parses multi-P videos and ugc_season collections', () => {
    const multiP = parseBilibiliViewResponse({
      bvid: 'BV1multiP001',
      title: '线性代数速成',
      pic: 'http://i0.hdslb.com/bfs/archive/cover.jpg',
      owner: { name: '数学老师' },
      pages: [
        { page: 1, part: '行列式', duration: 900 },
        { page: 2, part: '矩阵', duration: 1200 },
      ],
    });
    expect(multiP.primary.courseType).toBe('multi_p');
    expect(multiP.primary.coverUrl).toBe('https://i0.hdslb.com/bfs/archive/cover.jpg');
    expect(multiP.primary.episodes).toHaveLength(2);
    expect(multiP.collection).toBeNull();

    const withCollection = parseBilibiliViewResponse({
      bvid: 'BV1single001',
      title: '第1课',
      owner: { name: 'UP主' },
      pages: [{ page: 1, part: '第1课', duration: 300 }],
      ugc_season: {
        title: '完整系列合集',
        sections: [
          {
            title: '正片',
            episodes: [
              { bvid: 'BV1ep0000001', title: '第1课', arc: { duration: 300 } },
              { bvid: 'BV1ep0000002', title: '第2课', arc: { duration: 450 } },
            ],
          },
        ],
      },
    });
    expect(withCollection.primary.courseType).toBe('single');
    expect(withCollection.collection?.courseType).toBe('collection');
    expect(withCollection.collection?.episodes.map((e) => e.bvid)).toEqual([
      'BV1ep0000001',
      'BV1ep0000002',
    ]);
  });

  it('builds resume URLs with optional timestamp threshold >= 5s', () => {
    expect(buildBilibiliResumeUrl('BV1xx411c7mD', 2, 0)).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD?p=2'
    );
    expect(buildBilibiliResumeUrl('BV1xx411c7mD', 2, 3)).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD?p=2'
    );
    expect(buildBilibiliResumeUrl('BV1xx411c7mD', 2, 125.8)).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD?p=2&t=125'
    );
  });
});
