import { describe, expect, it } from 'vitest';
import {
  describeChaoxingUnexpectedPage,
  extractChaoxingTransferKey,
  extractChaoxingWorkListCandidates,
  extractChaoxingWorkListUrl,
  extractHtmlRedirectUrl,
  isChaoxingAntiSpiderResponse,
  isChaoxingLoginHtml,
  isChaoxingLoginUrl,
  isSafeChaoxingUrl,
  isValidChaoxingWorkListHtml,
  parseChaoxingCourseListHtml,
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

  it('parses course list HTML, extracts transferKey, and validates safe Chaoxing URLs', () => {
    const courseListHtml = `
      <ul class="course-list">
        <li class="course clearfix" courseid="201" clazzid="301" cpi="401">
          <div class="course-info">
            <h3 class="inlineBlock">
              <a href="https://mooc1.chaoxing.com/visit/stucoursemiddle?courseid=201&amp;clazzid=301&amp;cpi=401">
                <span class="course-name overHidden2" title="计算机网络">计算机网络</span>
              </a>
            </h3>
            <p class="line2">张老师</p>
            <p class="margint10">开课时间：2026-09-01 至 2027-01-15</p>
          </div>
        </li>
      </ul>
    `;

    const courses = parseChaoxingCourseListHtml(courseListHtml);
    expect(courses).toHaveLength(1);
    expect(courses[0]).toMatchObject({
      courseId: '201',
      clazzId: '301',
      cpi: '401',
      courseName: '计算机网络',
      teacherName: '张老师',
    });
    expect(courses[0].openTime).toContain('开课时间');

    expect(
      extractChaoxingTransferKey('<script>var transferKey = "CustomKey1234567";</script>')
    ).toBe('CustomKey1234567');

    expect(isSafeChaoxingUrl('https://mooc1.chaoxing.com/mooc2/work/dowork?workId=1')).toBe(true);
    expect(isSafeChaoxingUrl('https://i.chaoxing.com')).toBe(true);
    expect(isSafeChaoxingUrl('https://chaoxing.com.evil.example/login')).toBe(false);
    expect(isSafeChaoxingUrl('javascript:alert(1)')).toBe(false);
  });

  it('detects anti-spider/rate-limit pages and login pages without false positives on valid homework lists', () => {
    expect(isChaoxingLoginUrl('https://passport2.chaoxing.com/login?refer=https://i.chaoxing.com')).toBe(true);
    expect(isChaoxingLoginUrl('https://passport2.chaoxing.com/v5/login?fid=-1')).toBe(true);
    expect(isChaoxingLoginUrl('https://mooc1.chaoxing.com/mooc2/work/list')).toBe(false);

    expect(
      isChaoxingLoginHtml('<script>top.location.href="https://passport2.chaoxing.com/login?fid=0";</script>')
    ).toBe(true);
    expect(
      isChaoxingLoginHtml('<form action="/fanyalogin"><input id="unameId"/><input id="pwdId"/></form>')
    ).toBe(true);

    expect(
      isChaoxingAntiSpiderResponse(
        'https://mooc1.chaoxing.com/antispiderShowVerify.ac?refer=...',
        '<html><title>验证</title></html>',
        200
      )
    ).toBe(true);
    expect(
      isChaoxingAntiSpiderResponse(
        'https://mooc1.chaoxing.com/mooc2/work/list',
        '<html><body>您的访问过于频繁，请完成安全验证后继续</body></html>',
        200
      )
    ).toBe(true);
    expect(isChaoxingAntiSpiderResponse('https://mooc1.chaoxing.com/mooc2/work/list', '', 429)).toBe(true);

    // Valid homework list mentioning "验证码" in a homework title must NOT trigger anti-spider
    const validHomeworkMentioningCaptcha = `
      <div class="bottomList"><ul>
        <li data="https://mooc1.chaoxing.com/mooc2/work/dowork?courseId=1&amp;workId=2">
          <p class="overHidden2">实验：图形验证码识别与安全验证</p>
          <p class="status">未交</p>
        </li>
      </ul></div>
    `;
    expect(
      isChaoxingAntiSpiderResponse(
        'https://mooc1.chaoxing.com/mooc2/work/list',
        validHomeworkMentioningCaptcha,
        200
      )
    ).toBe(false);

    expect(
      describeChaoxingUnexpectedPage(
        'https://mooc1.chaoxing.com/mooc2/work/list?enc=secret',
        '<html><title>系统提示</title><body>参数错误</body></html>'
      )
    ).toContain('参数校验失败');

    // Large real course page with workEnc should not be hijacked by unrelated JS location.href
    const largeCoursePage =
      `<input type="hidden" id="workEnc" value="abc123" />` +
      'x'.repeat(7000) +
      `<script>function goOld(){ window.location.href = "/mycourse/studentcourse?courseId=1"; }</script>`;
    expect(
      extractHtmlRedirectUrl(largeCoursePage, 'https://mooc2-ans.chaoxing.com/mycourse/stu')
    ).toBeNull();
  });
});
