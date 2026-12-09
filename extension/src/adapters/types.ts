import type { AdapterId } from '@workingtable/shared';

export interface SiteAdapterDescriptor {
  id: AdapterId;
  label: string;
  phase: 'v1' | 'planned';
  matches: (url: string) => boolean;
}

export const SITE_ADAPTERS: SiteAdapterDescriptor[] = [
  {
    id: 'chaoxing',
    label: '学习通',
    phase: 'v1',
    matches: (url) => /(^|\.)chaoxing\.com$/i.test(new URL(url).hostname),
  },
  {
    id: 'bilibili',
    label: 'B 站网课',
    phase: 'v1',
    matches: (url) => /(^|\.)bilibili\.com$/i.test(new URL(url).hostname),
  },
  {
    id: 'zhihuishu',
    label: '智慧树',
    phase: 'planned',
    matches: (url) => /(^|\.)zhihuishu\.com$/i.test(new URL(url).hostname),
  },
  {
    id: 'icourse163',
    label: '中国大学 MOOC',
    phase: 'planned',
    matches: (url) => /(^|\.)icourse163\.org$/i.test(new URL(url).hostname),
  },
];
