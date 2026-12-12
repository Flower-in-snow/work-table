import { describe, expect, it } from 'vitest';
import {
  buildBilibiliCourseResumeUrl,
  buildBilibiliResumeUrl,
} from '@workingtable/shared';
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

  it('builds resume URLs without local timestamp so Bilibili native cross-platform resume works', () => {
    expect(buildBilibiliResumeUrl('BV1xx411c7mD')).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD'
    );
    expect(buildBilibiliResumeUrl('BV1xx411c7mD', 2)).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD?p=2'
    );
    expect(buildBilibiliResumeUrl('BV1xx411c7mD', 0)).toBe(
      'https://www.bilibili.com/video/BV1xx411c7mD?p=1'
    );
  });

  it('builds course resume URLs delegating cross-platform position to Bilibili', () => {
    expect(
      buildBilibiliCourseResumeUrl(
        { bvid: 'BV1multiP001', courseType: 'multi_p' },
        { bvid: 'BV1multiP001', pageNumber: 3 }
      )
    ).toBe('https://www.bilibili.com/video/BV1multiP001');

    expect(
      buildBilibiliCourseResumeUrl(
        { bvid: 'BV1single001', courseType: 'single' },
        { bvid: 'BV1single001', pageNumber: 1 }
      )
    ).toBe('https://www.bilibili.com/video/BV1single001');

    expect(
      buildBilibiliCourseResumeUrl(
        { bvid: 'BV1colRoot01', courseType: 'collection' },
        { bvid: 'BV1ep0000002', pageNumber: 1 }
      )
    ).toBe('https://www.bilibili.com/video/BV1ep0000002');

    expect(
      buildBilibiliCourseResumeUrl(
        { bvid: 'BV1colRoot01', courseType: 'collection' },
        { bvid: 'BV1ep0000002', pageNumber: 3 }
      )
    ).toBe('https://www.bilibili.com/video/BV1ep0000002?p=3');

    expect(
      buildBilibiliCourseResumeUrl(
        { bvid: 'BV1colRoot01', courseType: 'collection' },
        null
      )
    ).toBe('https://www.bilibili.com/video/BV1colRoot01');
  });
});
