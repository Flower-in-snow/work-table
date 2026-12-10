# WorkingTable 美化交接文档（HANDOFF）

> 本项目正在执行「Claude 宣传片风格」全面视觉升级。前序会话在完成 **3/8 阶段 + 第 4 阶段前半部分** 后中断。
> 本文档记录当前构建健康状态、已落地的视觉规范锚点，以及剩余 **5/8 模块** 的逐文件待办清单，便于无缝续做。

---

## 1. 当前状态与基线

- **Git 基线**：`0407d15 baseline: before Claude-style beautification`（当前所有改动均在工作区，尚未二次提交）。
- **中断点检查结果**：最后编辑的文件是 [DeadlinesCalendar.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/DeadlinesCalendar.tsx)（随后仅读取了 `TaskFormModal.tsx` 即中断）。已执行全量验证，**无需额外代码修复即可正常编译、构建与运行**：
  - `npm.cmd run typecheck`：shared / desktop / extension 全部通过。
  - `npm.cmd run build`：全仓构建成功（renderer + electron + extension）。
  - `npm.cmd run test`：16/16 测试全部通过（desktop 12 + extension 4）。
  - *(注：PowerShell 环境下需使用 `npm.cmd`)*
- **已安装的新增依赖**：
  - `desktop`：`motion` (^15.0.2)、`@fontsource/inter`、`@fontsource/source-serif-4`、`@fontsource/noto-serif-sc`；开发依赖 `@resvg/resvg-js`、`png-to-ico`。
  - `extension`：`@fontsource/inter`、`@fontsource/source-serif-4`、`@fontsource/noto-serif-sc`。
- **关键约束（来自 `/grill-me` 决策）**：
  - **不动**业务逻辑、IPC 通道、SQLite schema、同步协议、测试断言。
  - 保留所有 `data-polish-slot` 属性（参见 [POLISH_HOOKS.md](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/POLISH_HOOKS.md)）。
  - 原创 Logo 主题为**「书与笔」**（陶土橙圆角方底 + 奶油色手绘打开的书与斜放的笔），取 Claude 气质但不使用其星花商标。

---

## 2. 进度总览（3/8 完成，5/8 待完成）

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| 1. Create git baseline | ✅ 已完成 | 基线提交 `0407d15` |
| 2. Set up tokens, fonts, motion | ✅ 已完成 | 色板、CSS 变量、字体导入、MotionConfig、全量冷色类名替换 |
| 3. Restyle shared components | ✅ 已完成 | `Illustrations.tsx`、`Motion.tsx`、`Atmosphere.tsx`、`ToggleSwitch.tsx`、`VisualPlaceholder.tsx`、`Sidebar.tsx`、`App.tsx` |
| 4. Restyle pages and modals | 🚧 进行中（3/7 文件完成） | 已完成 `OverviewPage.tsx`、`DeadlinesPage.tsx`、`DeadlinesCalendar.tsx`；**余 4 文件待改** |
| 5. Restyle extension popup | ⬜ 待开始 | 扩展弹窗 CSS / JSX / 字体 / Logo |
| 6. Design logo and icons | ⬜ 待开始 | SVG 母版、托盘/应用 `.ico`、扩展多尺寸图标与 manifest |
| 7. Add preview demo data | ⬜ 待开始 | 仅开发环境生效的浏览器预览演示数据 |
| 8. Verify visuals, tests, build | ⬜ 待开始 | 深浅色全页面截图自查 + typecheck/test/build + 收尾 commit |

---

## 3. 视觉规范锚点（严格对齐已完成代码）

以下规范均以已落地的 [index.css](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/index.css)、[palette.cjs](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/theme/palette.cjs)、[tailwind.config.cjs](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/tailwind.config.cjs)、[Motion.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/Motion.tsx) 为单一真相来源。

### 3.1 色彩与透明度

**CSS 语义变量（优先使用变量，禁止写死冷灰 `slate` / 靛蓝 `indigo` / 纯黑 `#000` / 纯白 `#fff`）：**

| Token | 浅色 (`:root`) | 深色 (`.dark`) | 用途 |
| --- | --- | --- | --- |
| `--bg-canvas` | `#f5f0e8` | `#262624` | 主画布（奶油米白 / 暖炭黑） |
| `--bg-sidebar` | `#efe8dc` | `#1f1e1d` | 侧边栏背景 |
| `--bg-card` | `#fbf9f4` | `#30302e` | 主卡片容器 `.bento-card` |
| `--bg-elevated` | `#fffdf9` | `#353432` | 嵌套子卡片、输入框、高亮分段滑块 |
| `--bg-muted` | `#ede6da` | `#3a3936` | 次级底色、中性标签、分段控件槽 |
| `--border-subtle` | `#e3dacb` | `#43413d` | 默认 1px 弱边框、分割线 |
| `--border-strong` | `#cfc5b4` | `#57544e` | 悬浮态边框、未勾选复选框边框 |
| `--text-primary` | `#2b2620` | `#f2eee6` | 主文案 |
| `--text-secondary` | `#5e564b` | `#c9c2b6` | 次级文案 |
| `--text-muted` | `#8a8172` | `#9a9387` | 辅助说明、时间戳、眉标 |
| `--accent` | `#d97757` | `#e08a6c` | 主强调色（陶土橙） |
| `--accent-strong` | `#c96442` | `#d97757` | 主按钮底色、开关开启态 |
| `--accent-soft` | `#f6e0d5` | `rgba(217, 119, 87, 0.16)` | 聚焦环、选中底色、文本选区 |
| `--accent-ink` | `#ae5233` | `#eba78e` | 强调色链接文字 |

**大地色 Tailwind 色阶（`desktop/theme/palette.cjs`）：**
- `clay`（陶土橙 `#D97757`）、`ink`（暖灰）、`brick`（砖红 `#B5503C`，≤24h/逾期/报错）、`ochre`（赭黄 `#C8913A`，24–48h）、`mist`（雾蓝 `#6B8CA6`，48–72h/课程类型）、`sage`（鼠尾草绿 `#7D9A78`，>72h/成功/已学）、`lavender`（薰衣草灰紫 `#8E82A8`，未定 DDL）。

**透明度约定：**
- **主按钮前景文字**：统一用暖白 `#fffaf5`（而非 `text-white`）。
- **氛围色块 & 噪点**：浅色 `--blob-a/b/c` 分别为 `0.16 / 0.12 / 0.12`，`--grain-opacity: 0.05` (`multiply`)；深色为 `0.10 / 0.06 / 0.06`，`--grain-opacity: 0.07` (`soft-light`)。
- **列表项悬浮底**：`hover:bg-[var(--bg-muted)]/50` ~ `/70`。
- **深色模式语义标签底**：主徽章 `dark:bg-{color}-500/20`，来源/类型徽章 `/15`，提示条 `/10`。
- **归档 / 已完成弱化态**：`opacity-70`（卡片整体），日历非本月格 `opacity-40`。
- **弹窗遮罩**：`bg-ink-950/40 backdrop-blur-[3px]`（暖暗微糊，替代原无模糊 `bg-ink-950/50`）。

### 3.2 边框、圆角与阴影

- **主卡片**：`.bento-card`（`1px solid var(--border-subtle)`、`rounded-[1.25rem]`、`--shadow-card` 暖棕投影 `rgba(60, 40, 20, 0.04/0.12)`）；可交互卡片叠加 `.bento-card-hover`（悬浮升为 `--border-strong` + `--shadow-pop`）。
- **嵌套子卡片 / 预览框**：`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]`。
- **弹窗卡片**：`rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--shadow-pop)]`。
- **按钮 / 分段控件 / 徽章 / 工具栏下拉与搜索框**：胶囊形 `rounded-full`（直接使用 `.wt-btn-primary` / `.wt-btn-secondary` / `.wt-btn-dark` / `.wt-btn-sm` / `.wt-icon-btn` / `.wt-seg` / `.wt-seg-item` / `.wt-chip` / `.wt-chip-neutral`）。
- **表单控件**：`.wt-input`（`rounded-xl`、`bg-[var(--bg-elevated)]`、聚焦时 `border-color: var(--accent)` + `0 0 0 3px var(--accent-soft)`）。
- **虚线强调**：仅用于「未定 DDL」语义（`border-dashed border-lavender-300 dark:border-lavender-500/40`）。

### 3.3 字体、字重与字距

- **衬线标题 `.wt-title`**：`'Source Serif 4', 'Noto Serif SC', 'Songti SC', STSong, serif`，**`font-weight: 500`**（禁止在标题上用 `font-bold`），**`letter-spacing: -0.01em`**。
  - 总览 Hero 问候：`wt-title text-[34px] leading-[1.15]`
  - 二级页面主标题（`PageHeader`）：`wt-title text-[28px] leading-tight`
  - 区块 / 卡片 / 弹窗标题：`wt-title text-[17px]` ~ `text-xl`
- **眉标 `.wt-eyebrow`**：`11px`，`font-weight: 500`，**`letter-spacing: 0.08em`**，`uppercase`，`color: var(--text-muted)`。
- **正文无衬线**：`'Inter', 'PingFang SC', 'Microsoft YaHei UI', ...`，`font-feature-settings: 'cv11', 'ss01'`。卡片/列表标题用 `text-[15px]` 或 `text-[13px]` + `font-medium`；说明文案 `text-[13px]` 或 `text-xs` + `text-[var(--text-muted)]`。
- **数字与代码**：所有倒计时、百分比、学时、集数、时间戳一律加 `tabular-nums`；端口、Token、BV 号、快捷键加 `font-mono`。

### 3.4 动效曲线与复用组件

- **核心曲线**：`EASE_GENTLE = [0.22, 1, 0.36, 1]`（导出自 [Motion.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/Motion.tsx)），CSS 对应 `cubic-bezier(0.22, 1, 0.36, 1)`。慢出、轻盈、无多余弹跳。
- **无障碍兜底**：全局已启用 `<MotionConfig reducedMotion="user">` 与 `@media (prefers-reduced-motion: reduce)`。
- **标准动效模式**：
  - **页面切入**：`pageVariants`（已在 `App.tsx` 接入）。
  - **区块浮现**：`<Reveal delay={0.08 * n}>`（`y: 12→0, 0.6s EASE_GENTLE`）。
  - **列表错峰**：`staggerParent`（`staggerChildren: 0.05, delayChildren: 0.06`）+ `staggerChild`（`y: 10→0, 0.5s EASE_GENTLE`）。
  - **折叠展开**：`<AnimatePresence initial={false}>` + `height: 0 ↔ 'auto', opacity: 0 ↔ 1, duration: 0.35, ease: EASE_GENTLE`；展开箭头 `rotate: 0 ↔ 90, 0.3s EASE_GENTLE`。
  - **弹窗入场/退场**：`<AnimatePresence>` 包裹外层（不要在组件顶层 `if (!open) return null` 提前拦截导致退场动画失效）；遮罩 `opacity: 0→1 (0.24s)`；卡片 `opacity: 0→1, scale: 0.96→1, y: 10→0`，弹簧 `{ type: 'spring', stiffness: 360, damping: 28 }` 或 `0.32s EASE_GENTLE`。
  - **勾选完成**：`<DrawCheck checked={...} size={15|17|20} />`（取代 `CheckSquare`/`Square`）。
  - **进度条**：外槽 `data-polish-slot="progress-bar"` + 内条 `.wt-progress-fill bg-[var(--accent)]`（平滑宽度 + 3.6s 流光）。
  - **骨架屏**：图片加载中叠 `.wt-skeleton`，`onLoad` 后淡入（`transition-opacity duration-500`）。
  - **呼吸灯**：运行中/紧急状态点加 `.wt-breathe`。
- **已就绪可复用组件**：
  - [Atmosphere.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/Atmosphere.tsx)：`PageHeader`（支持 `eyebrow` / `title` / `subtitle` / `illustration` / `actions`）。
  - [Illustrations.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/Illustrations.tsx)：`LogoMark`、`DeskIllustration`、`EmptyTasksIllustration`、`EmptyCoursesIllustration`、`SyncIllustration`、`CoverArt`。
  - [VisualPlaceholder.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/VisualPlaceholder.tsx)：`variant="empty"` 已按 `slot` 自动选用对应线条插画；`variant="cover"` 已接入 `CoverArt`（支持传 `seed={course.id}`）。

---

## 4. 剩余 5/8 模块具体待办清单

### 模块 A（步骤 4 剩余）：页面与弹窗美化（4 个文件 + 1 处可选微调）

> 以下 4 个文件仅做过冷色→暖色类名批量替换，尚未应用 `.wt-*` 样式、衬线排版、动效和插画。

1. **[TaskFormModal.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/TaskFormModal.tsx)**
   - 用 `<AnimatePresence>` 包裹遮罩与弹窗（把 `if (!open) return null` 改为 `{open && (...)}` 放在 `AnimatePresence` 内），支持遮罩淡入 + 卡片弹簧缩放弹入/退场，点击遮罩与按 `Esc` 可关闭。
   - 保留 `data-polish-slot="modal-task-form"`，容器升级为 `rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-[var(--shadow-pop)]`。
   - 标题用 `wt-title text-lg`，关闭按钮用 `.wt-icon-btn`，所有输入/下拉/文本域统一改用 `.wt-input`，按钮统一用 `.wt-btn-secondary` / `.wt-btn-primary`，表单滚动区加 `.wt-scroll`。

2. **[BilibiliPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/BilibiliPage.tsx)**
   - 顶部改用 `<PageHeader eyebrow="Bilibili Courses" title="B 站网课中心" subtitle="..." actions={...} />`，「显示已归档」用轻巧胶囊切换或复选框，「手动添加」改 `.wt-btn-secondary`。
   - 快速导入栏输入框改 `.wt-input !rounded-full`，按钮改 `.wt-btn-primary`；右侧学时汇总卡片用 `.bento-card bento-card-hover p-5`，大号数字用 `wt-title tabular-nums`（可选 `<AnimatedNumber>` 展示在追门数）。
   - 空状态卡片标题改 `wt-title text-lg`，按钮改 `.wt-btn-primary`（`VisualPlaceholder` 已内置 `EmptyCoursesIllustration`）。
   - 课程卡片（保留 `data-polish-slot="bilibili-course-card"`、`bilibili-cover`、`progress-bar`）：
     - 外层用 `staggerParent` / `staggerChild` 错峰入场，卡片加 `bento-card-hover`。
     - **封面骨架屏**：新增 `loadedCovers` 状态，封面加载前叠 `.wt-skeleton`，`onLoad` 后平滑淡入；无封面/破图时传 `seed={course.id}` 给 `VisualPlaceholder variant="cover"`。注意原 `h-18` 在 Tailwind v3 默认 scale 中不存在，建议改为标准 `w-32 aspect-[16/10]` 或 `w-32 h-20`。
     - 课程标题改 `wt-title text-[17px]`，标签改 `.wt-chip`，百分比和时长加 `tabular-nums`，进度条内条加 `.wt-progress-fill bg-[var(--accent)]`。
     - 「继续观看」用 `.wt-btn-primary`（实心 Play 图标），目录/归档/删除按钮用 `.wt-btn-secondary wt-btn-sm` / `.wt-icon-btn`（目录箭头 `rotate: 0↔90`）。
     - 目录展开用 `<AnimatePresence initial={false}>` 高度平滑过渡（对齐 `DeadlinesPage` 子任务展开）；单集勾选改用 `<DrawCheck checked={ep.completed} size={16} />`，单集续播用 `.wt-btn-secondary wt-btn-sm`。

3. **[BilibiliImportModal.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/BilibiliImportModal.tsx)**
   - 同 `TaskFormModal`：`<AnimatePresence>` 遮罩淡入 + 卡片弹簧弹出/退场，`rounded-3xl`，保留 `data-polish-slot="modal-bilibili-import"`，支持 `Esc` / 遮罩关闭。
   - 模式切换改用 `.wt-seg` + `.wt-seg-item[data-active=...]`。
   - 标题用 `wt-title text-lg`，表单项统一 `.wt-input`，按钮统一 `.wt-btn-primary` / `.wt-btn-secondary` / `.wt-icon-btn`，预览卡片用 `rounded-2xl bg-[var(--bg-elevated)]`，列表滚动加 `.wt-scroll`。

4. **[SyncSettingsPage.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/pages/SyncSettingsPage.tsx)**
   - 顶部改用 `<PageHeader eyebrow="Sync & Settings" title="同步与设置" subtitle="..." illustration={<SyncIllustration className="w-full h-full" />} />`。
   - 各区块卡片用 `<Reveal>` 错落浮现，区块标题改 `wt-title text-[17px]`，状态点加 `.wt-breathe`（运行中），徽章改 `.wt-chip`。
   - 端口输入与「应用端口」、Token 展示框与显示/复制/重置按钮统一 `.wt-input` / `.wt-btn-primary` / `.wt-btn-secondary` / `.wt-icon-btn`。
   - 平台适配器行悬浮微亮，标签改 `.wt-chip-neutral`。
   - 同步日志条标签改 `.wt-chip` / `.wt-chip-neutral`，时间加 `tabular-nums`。
   - 底部「通用与本地备份」按钮统一 `.wt-btn-secondary` + 「导出 JSON 备份」用 `.wt-btn-dark`。

5. *(可选微调)* **[DeadlinesCalendar.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/DeadlinesCalendar.tsx)**
   - 第 133–141 行 `AnimatePresence custom={direction}` 内 `motion.div` 使用了内联 `exit={{ opacity: 0, x: direction * -36 }}`；改为 variant 函数 `exit: (dir: number) => ({ opacity: 0, x: dir * -36 })` 可确保连续反向切换月份时退场方向完全准确。

---

### 模块 B（步骤 5）：浏览器扩展弹窗美化

- **[extension/src/popup/main.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/extension/src/popup/main.tsx)**
  - 引入本地打包字体：`@fontsource/inter/400.css`、`500.css`、`600.css`、`@fontsource/source-serif-4/500.css`、`@fontsource/noto-serif-sc/500.css`（扩展弹窗体积敏感，可仅引入需要的字重；如打包体积过大可检查 `extension/dist/assets` 大小并酌情只留 `source-serif-4` + 系统宋体，或保留 `noto-serif-sc/500.css`）。
- **[extension/src/popup/popup.css](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/extension/src/popup/popup.css)**
  - 全量迁移至与桌面端一致的 CSS 变量（浅色默认 `#f5f0e8` / `#fbf9f4` / `#e3dacb` / `#2b2620` / `#d97757`，并通过 `@media (prefers-color-scheme: dark)` 适配暖炭黑 `#262624` / `#30302e`）。
  - 卡片圆角升至 `16px`，暖棕弱阴影；标题用衬线体 `.title { font-family: 'Source Serif 4', 'Noto Serif SC', serif; font-weight: 500; }`；按钮改为胶囊形 `border-radius: 999px`、主按钮 `#c96442` 配暖白字 `#fffaf5`；状态徽章改用大地色（鼠尾草绿 `badge-ok`、赭黄 `badge-warn`、暖灰 `badge-off`）；加上轻量 CSS 淡入动画与 `.wt-scroll` 细滚动条；输入框聚焦环改陶土橙柔光。
- **[extension/src/popup/Popup.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/extension/src/popup/Popup.tsx)**
  - 将 `<div className="logo">WT</div>` 替换为与桌面端同源的「书与笔」内联 SVG Logo（28×28）。
  - 保持所有 `chrome.runtime.sendMessage` 通信和表单/勾选交互不变，仅优化少量内联样式与类名结构。

---

### 模块 C（步骤 6）：原创 Logo 与全平台图标生成

> 图形母版已定稿在 [Illustrations.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/components/Illustrations.tsx) 的 `LogoMark` 中（`viewBox="0 0 64 64"`，陶土橙 `#D97757` 圆角底 + 奶油色 `#FBF5EC` 手绘书与笔）。

1. **保存 SVG 母版**：
   - `desktop/assets/logo.svg`：完整 64×64「书与笔」矢量图（与 `LogoMark` 一致，大尺寸可用柔和圆角 `rx="15"`）。
   - `desktop/assets/logo-tray.svg`：面向 16px/32px 托盘的**粗线条简化版**（去掉书页细纹、加粗书本轮廓与笔身，确保 Windows 托盘 16×16 下清晰辨识）。
2. **重写 [desktop/scripts/generate-icon.mjs](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/scripts/generate-icon.mjs)**：
   - 使用已安装的 `@resvg/resvg-js` 与 `png-to-ico`：
     - 从 `logo-tray.svg` 渲染 `desktop/assets/tray-icon.png`（32×32，供高 DPI 托盘缩放）。
     - 从 `logo.svg` 渲染多尺寸 PNG（16/32/48/64/128/256），合成 `desktop/assets/app-icon.ico` 与 `desktop/assets/app-icon.png`（256×256）。
     - 同步输出扩展图标至 `extension/public/icons/icon-{16,32,48,128}.png`（其中 16px 用简化版，32/48/128px 用完整版）。
3. **接入 Electron 与扩展**：
   - [desktop/electron/main.ts](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/electron/main.ts)：`createMainWindow()` 的 `icon` 优先加载 `../assets/app-icon.ico`（回退 `app-icon.png` / `tray-icon.png`）。
   - [desktop/electron/tray.ts](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/electron/tray.ts)：确认加载新生成的 `tray-icon.png`（可选更新 `FALLBACK_PNG_DATA_URL` 为陶土橙回退图）。
   - [extension/public/manifest.json](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/extension/public/manifest.json)：补充顶层 `"icons"` 与 `"action.default_icon"` 指向 `icons/icon-{16,32,48,128}.png`。

---

### 模块 D（步骤 7）：仅开发环境生效的浏览器预览演示数据

- 新建 `desktop/src/dev/previewData.ts`：
  - 构造贴近真实学习场景的示例数据：
    - `PREVIEW_TASKS`：覆盖全部 5 级紧迫度（≤24h、24–48h、48–72h、>72h、未定 DDL）+ 1 条已完成任务 + 带子任务的条目，时间相对 `Date.now()` 动态生成，确保无论哪天打开都能完整展示 5 种大地色与日历分布。
    - `PREVIEW_COURSES`：2–3 门 B 站网课（包含有进度/未开始/带封面占位），用于展示进度条流光、学时统计与目录展开。
    - `PREVIEW_SYNC_LOGS`：3–5 条学习通/B 站同步日志。
- 接入 [desktop/src/App.tsx](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/desktop/src/App.tsx)：
  - 仅在 `import.meta.env.DEV && !window.workingTable` 时载入演示数据（生产打包完全 tree-shake 掉，不影响真实 Electron 运行）；
  - 并在纯浏览器预览下支持前端本地 state 响应勾选任务/子任务、切换主题、开关同步模拟、增删编辑任务，方便交互与截图自查。

---

### 模块 E（步骤 8）：视觉自查、测试与收尾提交

1. **视觉自查**：
   - 启动 `desktop` Vite 开发服务器（`npm.cmd --workspace=@workingtable/desktop run dev:renderer`），使用内置浏览器逐页截图检查：
     - 浅色 & 深色模式下的 4 个主页面：`总览看板`、`作业与 DDL`（列表视图 + 月度日历视图 + 展开子任务 + `TaskFormModal` 弹窗）、`B 站网课`（展开目录 + `BilibiliImportModal` 弹窗）、`同步与设置`。
     - 扩展弹窗：可直接预览 `extension/popup.html`（或构建后在浏览器打开 `extension/dist/popup.html` 核对样式）。
   - 核对要点：中英文衬线字体是否正确加载、深浅色对比度、无残余冷灰/靛蓝、无溢出裁切、封面骨架屏/占位正常。
2. **自动化验证**：
   - `npm.cmd run typecheck`
   - `npm.cmd run test`
   - `npm.cmd run build`（验证图标脚本生成全部 PNG/ICO 及扩展 `dist/icons/` 存在）
3. **Git 提交**：
   - 所有验证通过后，执行 `git add -A` 并提交清晰 commit（例如 `feat(ui): apply warm Claude-promo visual redesign and book-pen icons`）。
