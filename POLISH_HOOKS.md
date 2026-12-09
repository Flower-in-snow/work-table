# 动画与美术扩展占位说明 (POLISH_HOOKS)

阶段 2 聚焦业务功能与架构落地，所有动画效果与美术视觉元素均已预留语义化插槽（`data-polish-slot`），方便后续直接替换为精细动效或插画，无需改动任何业务状态或 IPC 逻辑。

## 1. 主题变量与基础卡片样式
- 位置：[index.css](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/index.css)
- CSS 变量：`--bg-canvas`、`--bg-card`、`--bg-muted`、`--border-subtle`、`--text-primary`、`--text-secondary`、`--text-muted`（支持 `.dark` 深色切换）
- 通用卡片类名：`.bento-card`

## 2. 专用视觉占位组件
- 组件：[VisualPlaceholder.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/VisualPlaceholder.tsx)
- 用途：
  - `variant="empty"`：各页面空状态插画占位（可替换为自定义 SVG 插画 / Lottie 动效）
  - `variant="cover"`：B 站网课封面缺失或加载失败时的封面占位图

## 3. 已标注的 `data-polish-slot` 清单
| 插槽标识 (`data-polish-slot`) | 所在组件 / 页面 | 建议后续美化方向 |
| --- | --- | --- |
| `kpi-deadlines` / `kpi-bilibili` / `kpi-sync` | [OverviewPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/OverviewPage.tsx) | 数值滚动计数动画、卡片悬停微动效与图标渐变装饰 |
| `task-card` | [DeadlinesPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/DeadlinesPage.tsx) | 勾选完成打勾动效、子任务折叠展开高度过渡、未定 DDL 虚线提醒卡片美化 |
| `overview-urgent-ddls` / `overview-bilibili-courses` | [OverviewPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/OverviewPage.tsx) | 列表入场错峰过渡、紧迫条目呼吸指示、未定 DDL 底部提醒条动效 |
| `deadlines-calendar` | [DeadlinesCalendar.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/DeadlinesCalendar.tsx) | 月份切换滑动过渡、日期格选中态美化 |
| `bilibili-course-card` / `bilibili-cover` | [BilibiliPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/BilibiliPage.tsx) | 封面图加载骨架屏、卡片精致圆角与阴影层次 |
| `progress-bar` | [BilibiliPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/BilibiliPage.tsx) / [OverviewPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/OverviewPage.tsx) | 进度条平滑宽度过渡与流光高亮 |
| `modal-task-form` / `modal-bilibili-import` | [TaskFormModal.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/TaskFormModal.tsx) / [BilibiliImportModal.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/BilibiliImportModal.tsx) | 弹窗遮罩淡入与卡片缩放弹入动画 |
| `empty-deadlines` / `empty-bilibili` | [VisualPlaceholder.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/VisualPlaceholder.tsx) | 定制手绘/扁平 SVG 缺省插画 |
