import { describe, expect, it } from 'vitest';
import {
  extractChaoxingWorkListCandidates,
  extractChaoxingWorkListUrl,
  extractHtmlRedirectUrl,
  isValidChaoxingWorkListHtml,
  parseChaoxingDeadlineText,
  parseChaoxingWorkListHtml,
} from '../src/adapters/chaoxing/parser.js';

describe('Chaoxing pure HTML parsers', () => {
  const now = new Date('2026-12-10T12:00:00.000Z').getTime();

  it('parses relative countdowns, explicit timestamps, and undated markers', () => {
    expect(parseChaoxingDeadlineText('剩余 5小时30分钟', now)).toBe(
      new Date(now + 5.5 * 3600 * 1000).toISOString()
    );
    expect(parseChaoxingDeadlineText('剩余 2天4小时', now)).toBe(
      new Date(now + (2 * 24 + 4) * 3600 * 1000).toISOString()
    );

    const explicit = parseChaoxingDeadlineText('截止时间：2026-12-15 23:59', now);
    expect(explicit).not.toBeNull();
    expect(new Date(explicit!).getFullYear()).toBe(2026);
    expect(new Date(explicit!).getMonth()).toBe(11);
    expect(new Date(explicit!).getDate()).toBe(15);

    expect(parseChaoxingDeadlineText('无截止时间', now)).toBeNull();
    expect(parseChaoxingDeadlineText('不限时', now)).toBeNull();
    expect(parseChaoxingDeadlineText('', now)).toBeNull();
  });

  it('extracts Chaoxing homework list candidates from work/list, dataname=zy, and attribute-order-agnostic workEnc', () => {
    const htmlWithDirectList = `
      <li dataname="zy"><a data-url="/mooc2/work/list?courseId=123&amp;classId=456&amp;cpi=789&amp;ut=s&amp;enc=abc">作业</a></li>
    `;
    expect(
      extractChaoxingWorkListUrl(htmlWithDirectList, 'https://mooc1.chaoxing.com/mycourse/stu', {
        courseId: '123',
        clazzId: '456',
        cpi: '789',
      })
    ).toBe(
      'https://mooc1.chaoxing.com/mooc2/work/list?courseId=123&classId=456&cpi=789&ut=s&enc=abc'
    );

    // Reversed attribute order (value before id) + mooc2-ans origin should route to mooc1.chaoxing.com/mooc2/work/list
    const htmlWithReversedEnc = `<input type="hidden" value="secret999" id="workEnc" />`;
    const candidates = extractChaoxingWorkListCandidates(
      htmlWithReversedEnc,
      'https://mooc2-ans.chaoxing.com/mycourse/stu',
      {
        courseId: '100',
        clazzId: '200',
        cpi: '300',
      }
    );
    expect(candidates[0]).toBe(
      'https://mooc1.chaoxing.com/mooc2/work/list?courseId=100&classId=200&cpi=300&ut=s&enc=secret999'
    );
    expect(candidates).toContain(
      'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/list?courseId=100&classId=200&cpi=300&ut=s&enc=secret999'
    );
    expect(candidates).toContain(
      'https://mooc1.chaoxing.com/work/getAllWork?courseId=100&classId=200&isdisplaytable=2&mooc=1&ut=s&enc=secret999&cpi=300'
    );
  });

  it('extracts meta refresh and JS redirects and validates homework list HTML', () => {
    expect(
      extractHtmlRedirectUrl(
        '<meta http-equiv="refresh" content="0;url=/mycourse/studentcourse?courseId=1">',
        'https://mooc1.chaoxing.com/visit/stucoursemiddle'
      )
    ).toBe('https://mooc1.chaoxing.com/mycourse/studentcourse?courseId=1');

    expect(
      extractHtmlRedirectUrl(
        '<script>window.location.href = "https://mooc2-ans.chaoxing.com/mycourse/stu?courseId=1";</script>',
        'https://mooc1.chaoxing.com/visit/stucoursemiddle'
      )
    ).toBe('https://mooc2-ans.chaoxing.com/mycourse/stu?courseId=1');

    expect(isValidChaoxingWorkListHtml('<html><title>用户登录</title></html>')).toBe(false);
    expect(isValidChaoxingWorkListHtml('<html><body>404 Not Found</body></html>')).toBe(false);
    expect(
      isValidChaoxingWorkListHtml('<div class="bottomList"><ul>暂无作业</ul></div>')
    ).toBe(true);
  });

  it('parses mooc2 homework list HTML including nested <span><i> tags inside .time', () => {
    const sampleHtml = `
      <div class="bottomList">
        <ul>
          <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=88&amp;workId=1001">
            <div class="right-content">
              <p class="overHidden2 fl"><span>信号与系统第3次作业</span></p>
              <p class="status fl"><span>未交</span></p>
              <div class="time notOver"><span><i class="icon-djs"></i>剩余 12小时</span></div>
            </div>
          </li>
          <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=88&amp;workId=1002">
            <div class="right-content">
              <p class="overHidden2 fl">实验预习报告</p>
              <p class="status fl">未交</p>
              <div class="time notOver"><span><i class="icon-djs"></i>剩余 1天12小时</span></div>
            </div>
          </li>
          <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=88&amp;workId=1003">
            <div class="right-content">
              <p class="overHidden2 fl">期中综述（无截止）</p>
              <p class="status fl">未交</p>
              <div class="time notOver"><span>无截止时间</span></div>
            </div>
          </li>
          <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=88&amp;workId=1004">
            <div class="right-content">
              <p class="overHidden2 fl">第一章练习</p>
              <p class="status fl">已完成</p>
              <div class="time">已截止</div>
            </div>
          </li>
        </ul>
      </div>
    `;

    const items = parseChaoxingWorkListHtml(
      sampleHtml,
      '信号与系统',
      '88',
      'https://mooc1.chaoxing.com/mooc2/work/list',
      now
    );

    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({
      externalId: 'chaoxing-88-1001',
      title: '信号与系统第3次作业',
      courseName: '信号与系统',
      priority: 'high',
      status: 'todo',
    });
    expect(items[0].dueAt).toBe(new Date(now + 12 * 3600 * 1000).toISOString());
    expect(items[1]).toMatchObject({
      externalId: 'chaoxing-88-1002',
      priority: 'medium',
      status: 'todo',
    });
    expect(items[1].dueAt).toBe(new Date(now + 36 * 3600 * 1000).toISOString());
    expect(items[2]).toMatchObject({
      externalId: 'chaoxing-88-1003',
      dueAt: null,
      status: 'todo',
    });
    expect(items[3]).toMatchObject({
      externalId: 'chaoxing-88-1004',
      status: 'done',
    });
  });
});
