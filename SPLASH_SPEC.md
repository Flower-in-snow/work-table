# WorkingTable 启动动画（Splash）实现规格

> 本文档是 `/grill-me` 访谈的最终结论，供实现模型直接执行。所有「决策」均已与用户确认；标注 **[实现自定]** 的条目由实现模型自行选择，但必须满足对应约束。
> 配套阅读：[HANDOFF.md](./HANDOFF.md)（视觉规范第 3 节是色彩/字体/动效的单一真相来源）、[POLISH_HOOKS.md](./POLISH_HOOKS.md)。

---

## 0. 决策总览

| # | 议题 | 决策 |
| --- | --- | --- |
| 1 | 用途 | WorkingTable 桌面端的启动动画；整个应用之后用户自行打包为 exe（打包本身不在本任务范围） |
| 2 | 载体 | 独立的无边框 Splash `BrowserWindow`，与初始化并行播放，播完交接主窗口 |
| 3 | 尺寸 | 与主窗口**同尺寸、同位置**（1200×780，居中），结束时无缝叠化成主界面 |
| 4 | 时长 | 主体约 3.2s，加上交接共约 3.5s；点击 / 任意键 / Esc 可跳过 |
| 5 | 触发 | 每次**冷启动**都播；托盘唤起、快捷键、second-instance 不播；设置页开关可关闭，状态存 `userData/splash.json` |
| 6 | 主题 | 跟随 App 主题：切换主题时镜像写入 `splash.json`；文件缺失时跟随 `nativeTheme.shouldUseDarkColors` |
| 7 | 叙事 | 方案 A：手绘描线画出「书与笔」→ 笔划入写下一笔 → 陶土橙底晕开 → 衬线字标浮现 |
| 8 | 文案 | 字标 `WorkingTable` + 英文标语 `Read. Plan. Get it done.` |
| 9 | 标语样式 | Source Serif 4，三个短句依次浮现，`done.` 用陶土橙 `--accent` |
| 10 | 交接 | 共享元素飞入：Logo + 字标缩小飞到侧边栏左上角，落位后叠化到主窗口 |
| 11 | 声音 | 无声 |
| 12 | 背景 | 复用主界面氛围（噪点 + 2 团大地色光晕缓慢漂移）**+** 周围散落手绘小涂鸦 |
| 13 | 涂鸦 | 6–8 个产品主题涂鸦：对勾、小时钟、书签、弧线、圆点、四角闪光；稀疏环绕 Logo |
| 14 | 技术栈 | **[实现自定]**，但必须满足第 6 节性能约束 |
| 15 | 兜底 | 跳过 / 减弱动画 / 初始化超时 / 加载失败均按第 5 节处理 |
| 16 | 就绪信号 | 渲染进程首屏数据画好后发新增 IPC `app:rendererReady` |
| 17 | 主界面接力 | 侧边栏静止；右侧内容区等 `splash:done` 后再播错峰浮现 |
| 18 | 调试入口 | 浏览器预览页 `splash.html?preview=1` + 设置页「重播」按钮 |

---

## 1. 硬性约束（继承自前序美化工作）

- **不改动**：业务逻辑、**现有** IPC 通道、SQLite schema、同步协议、测试断言。只允许**新增** IPC 通道。
- 保留所有 `data-polish-slot` 属性。
- **禁止**画放射状「星花」或任何类似 Claude 商标的图形。四角闪光必须是 4 个尖角的菱形星（✦），不能是多瓣放射花。
- 字体必须本地打包（`@fontsource/*`），离线可用。
- 完成后 `npm.cmd run typecheck`、`npm.cmd run test`、`npm.cmd run build` 全部通过（PowerShell 下用 `npm.cmd`）。

---

## 2. 视觉规格

### 2.1 画布与氛围

| 元素 | 浅色 | 深色 |
| --- | --- | --- |
| 画布底色 | `--bg-canvas` `#f5f0e8` | `#262624` |
| 光晕 A（陶土橙） | `rgba(217,119,87,0.16)` | `rgba(217,119,87,0.10)` |
| 光晕 B（赭黄） | `rgba(200,145,58,0.12)` | `rgba(200,145,58,0.06)` |
| 噪点 | 不透明度 0.05，`multiply` | 不透明度 0.07，`soft-light` |
| 主强调色 `--accent` | `#d97757` | `#e08a6c` |
| 次级文字 `--text-secondary` | `#5e564b` | `#c9c2b6` |
| 主文字 `--text-primary` | `#2b2620` | `#f2eee6` |

- 两团光晕为大半径高斯模糊圆，在整个动画过程中只漂移 10–16px，不能抢 Logo 的戏。
- 噪点直接复用 `index.css` 第 121 行附近的 grain 实现方式（或同等 SVG feTurbulence）。
- Windows 11 下主窗口有 DWM 圆角，Splash 画布建议加 `border-radius: 8px`，避免交接时角落错位。

### 2.2 Logo（「书与笔」）

- **唯一来源**：`desktop/assets/logo.svg`（viewBox 64×64）。路径不得另行重绘，只能拆分图层做动画。
- Splash 中 Logo 显示尺寸约 **120px**，位于画布水平居中、垂直方向略高于中心（整组「Logo + 字标 + 标语」作为一个整体在视觉上居中）。
- 图层拆分：
  1. `bg`：圆角方底 `rect rx=15`，填充 `#D97757`
  2. `pageL`：左页路径
  3. `pageR`：右页路径
  4. `pageLines`：左页两道细纹（stroke-width 2.2，opacity 0.7）
  5. `pen`：笔身（两层：带 `#D97757` 描边的底层 + 奶油色填充层 + 笔尖分割线）
  6. `squiggle`：右页小波浪线 `M36 37.6c1.4-1.5 2.6 0.4 3.8-0.9`
- **晕开之前**：书页和波浪线的描线颜色为 `--accent`（深色模式 `#e08a6c`），画在画布上；笔为 `--accent` 描边、透明填充。
- **晕开之后**：描线颜色过渡到奶油色 `#FBF5EC`，笔填充过渡到 `#FBF5EC`、描边过渡到 `#D97757`，与 `logo.svg` 最终态完全一致。
- 落位后加与侧边栏一致的投影：`drop-shadow(0 4px 10px rgba(201,100,66,0.3))`。

### 2.3 文字

| 元素 | 字体 | 字重 | 字号 | 字距 | 颜色 |
| --- | --- | --- | --- | --- | --- |
| 字标 `WorkingTable` | Source Serif 4 | 500 | ~44px | -0.01em | `--text-primary` |
| 标语 `Read. Plan. Get it done.` | Source Serif 4 | 400 | ~18px | 0 | `--text-secondary`；`done.` 用 `--accent` |
| 超时提示 `Preparing your workspace…` | Inter | 400 | 12px | 0.02em | `--text-muted` |

- 标语拆成三段：`Read.` / `Plan.` / `Get it ` + `done.`（`done.` 单独一个 span 着色）。
- 只需 Source Serif 4 拉丁子集的 400、500 两个字重，加上 Inter 400（仅用于超时提示）。**不加载中文字体。**
- 必须在 `document.fonts.ready`（或对两个字重显式 `FontFace.load()`）之后才开始时间轴，避免 FOUT。字体加载加一个 600ms 超时，超时就直接开播。

### 2.4 手绘涂鸦

- 数量 6–8 个：对勾、小时钟（圆加两根指针）、书签（带 V 形缺口的竖条）、弧线、圆点（1–2 个实心小圆）、四角闪光 ✦（1–2 个）。
- 分布：以 Logo 中心为圆心、半径约 180–320px 的环带上，稀疏且不对称。必须**避开**字标和标语所在的矩形区域（外扩 24px 安全边距）。
- 线条：stroke-width 2px，`stroke-linecap: round`，`stroke-linejoin: round`；手绘感来自路径本身略带不规则（不要用完美几何）。
- 颜色从大地色里取，每个涂鸦一种：陶土橙 `#D97757`、赭黄 `#C8913A`、鼠尾草绿 `#7D9A78`、雾蓝 `#6B8CA6`、薰衣草灰紫 `#8E82A8`；不透明度 0.5–0.7（深色模式下可略提高到 0.6–0.8 以保证可见）。
- 尺寸 18–36px。

### 2.5 缓动

- 统一使用 `EASE_GENTLE = cubic-bezier(0.22, 1, 0.36, 1)`，**不允许弹跳 / overshoot**。
- 描线动画（stroke-dashoffset / pathLength 0→1）可以用 `cubic-bezier(0.65, 0, 0.35, 1)`（ease-in-out）模拟真实运笔，这是唯一例外。

---

## 3. 时间轴（单位：秒）

### 3.1 主体（0 → 2.70）

| 时间 | 元素 | 动作 |
| --- | --- | --- |
| 0.00 | 画布 | 第 1 帧就是纯色画布（不能出现白闪或透明闪） |
| 0.00–0.25 | 光晕、噪点 | opacity 0→1 |
| 0.25–0.85 | `pageL` | 描线 0→1 |
| 0.45–1.05 | `pageR` | 描线 0→1 |
| 0.85–1.20 | `pageLines` | 描线 0→1（两道错开 0.08s） |
| 0.50–1.60 | 涂鸦 ×6–8 | 依次描线（每个 0.45s，间隔约 0.15s，顺序围绕 Logo 顺时针）；圆点改用 scale 0→1 + opacity |
| 1.00–1.40 | `pen` | 从右上方 (+24px, −24px) 滑入到位，opacity 0→1，EASE_GENTLE |
| 1.30–1.55 | `squiggle` | 描线 0→1（与笔尖同步，像是笔写出来的） |
| 1.50–1.95 | `bg` 圆角方底 | 从中心 scale 0.6→1、opacity 0→1；同时线条和笔按 2.2 节做颜色过渡 |
| 1.85–2.30 | 字标 | y 12→0、opacity 0→1 |
| 2.05 / 2.17 / 2.29 起 | 标语三段 | 每段 y 8→0、opacity 0→1，时长 0.40s（最后一段在 2.69 结束） |
| 2.70 | — | **最早交接点 `T_MIN`** |

### 3.2 等待（仅在主窗口尚未就绪时出现）

- 停在最后一帧，Logo 做极轻的呼吸效果：scale 1 ↔ 1.015，周期 2.4s，ease-in-out，无限循环。
- 从启动开始算超过 **10s**：标语下方 16px 处淡入 `Preparing your workspace…`（0.4s）。
- 超过 **30s** 或收到初始化错误：见第 5 节。

### 3.3 交接（共 0.80s，从 `H = max(T_MIN, 主窗口就绪时刻)` 开始）

| 时间 | 元素 | 动作 |
| --- | --- | --- |
| H+0.00–0.20 | 标语、超时提示 | opacity →0 |
| H+0.00–0.25 | 涂鸦 | opacity →0，同时各自沿远离 Logo 的方向漂移 6px |
| H+0.10–0.70 | Logo、字标 | **共享元素飞入**：用 transform 平移和缩放到侧边栏 Logo / 字标的真实位置。Logo 120px→34px，字标 44px→17px；EASE_GENTLE；落位时与主窗口里的元素像素对齐 |
| H+0.15–0.55 | 画布底色、光晕、噪点 | opacity →0，露出下方主窗口（Splash 窗口需要 `transparent: true`） |
| H+0.70–0.80 | Logo、字标 | opacity →0（下方就是真实的侧边栏 Logo，视觉上无变化） |
| H+0.80 | 窗口 | 销毁 Splash，`mainWindow.focus()`，向主窗口渲染进程发 `splash:done` |

- **飞行终点坐标不要写死**：主窗口渲染进程在发送 `app:rendererReady` 时，附带侧边栏 Logo 和字标的 `getBoundingClientRect()`（CSS 像素，相对窗口内容区左上角）。Splash 与主窗口同 bounds、同缩放比，所以坐标可以直接使用。
  - 建议给侧边栏的 Logo 和字标元素加上 `data-splash-anchor="logo"` / `data-splash-anchor="wordmark"`，用于查询。这只是新增属性，不改动现有 `data-polish-slot`。
  - 兜底常量（侧边栏 `px-4 pt-5` + 内层 `px-2`，见 `Sidebar.tsx` 第 41–52 行）：Logo 左上角约 (24, 20)，34×34；字标起点约 x = 24 + 34 + 12 = 70，与 Logo 垂直居中对齐。以实测为准。
- 字标缩放时必须保证缩放后字形和侧边栏 17px 的 `wt-title` 一致（同字体、同字重、同字距）。用 `transform: scale` 缩放，不要用 font-size 动画。

---

## 4. 进程与窗口编排

```mermaid
sequenceDiagram
    participant M as 主进程
    participant S as Splash 窗口
    participant W as 主窗口渲染进程
    M->>M: 读取 userData/splash.json
    alt enabled
        M->>S: 创建 Splash 窗口（共享 bounds，ready-to-show 后再 show）
        S->>S: 字体就绪 → 开始时间轴
    end
    M->>M: 打开 SQLite / 启动同步服务 / 注册 IPC
    M->>W: 创建主窗口（show:false，相同 bounds）
    W->>W: 拉取首屏数据 → fonts.ready → 两帧 rAF
    W->>M: app:rendererReady { logoRect, wordmarkRect }
    M->>M: mainWindow.showInactive()，确保 Splash 仍在最上层
    M->>S: splash:mainReady { logoRect, wordmarkRect }
    S->>S: 等到 T_MIN → 播放交接
    S->>M: splash:handoffComplete
    M->>S: 销毁
    M->>W: splash:done
    W->>W: 右侧内容区开始错峰浮现
```

### 4.1 窗口 bounds

- 在 `app.whenReady()` 之后**只计算一次** bounds：在 `screen.getPrimaryDisplay().workArea` 内居中放置 1200×780；如果工作区不够大，就钳制到工作区大小（同时遵守主窗口 `minWidth 960 / minHeight 640`）。
- Splash 和主窗口都显式传入同一组 `x / y / width / height`。

### 4.2 Splash 窗口参数（参考值）

- `frame: false`、`transparent: true`、`resizable: false`、`movable: false`、`skipTaskbar: true`、`show: false`、`backgroundColor: '#00000000'`、`hasShadow: false`
- 使用独立的 preload（如 `splash-preload.cjs`），开启 `contextIsolation`，关闭 `nodeIntegration`；只暴露 Splash 需要的少量 API。
- 在 `ready-to-show` 后再 `show()`，保证第一帧就是画好的画布。
- 主进程要先等 Splash 的 `ready-to-show`（最多等 1s）再开始打开 SQLite，避免主进程同步工作推迟 Splash 的首帧。
- `mainWindow.showInactive()` 之后调用 `splashWindow.moveTop()`（必要时在交接期间临时 `setAlwaysOnTop(true)`），确保 Splash 一直在主窗口之上。**[实现自定]** 具体方式，但必须在 Windows 上实测 z-order 正确。

### 4.3 主窗口改动（最小化）

- 从「创建即显示」改为 `show: false`，由 Splash 流程负责显示。Splash 关闭（开关为 off）时，在 `ready-to-show` 时直接 `show()`，行为与现在一致。
- 现有的 `close → hide` 托盘逻辑、`second-instance`、全局快捷键、`activate` **都不触发 Splash**。

### 4.4 新增 IPC 通道（只新增，不改动现有通道）

| 通道 | 方向 | 载荷 | 用途 |
| --- | --- | --- | --- |
| `app:rendererReady` | 主窗口 → 主进程 | `{ logoRect, wordmarkRect }` | 首屏已画好 |
| `splash:getLaunchState` | 主窗口 → 主进程（invoke） | → `{ active: boolean }` | 渲染进程决定是否先隐藏内容区 |
| `splash:done` | 主进程 → 主窗口 | — | 开始内容区错峰浮现 |
| `splash:getConfig` | 主窗口 → 主进程（invoke） | → `{ enabled }` | 设置页读取开关 |
| `splash:setEnabled` | 主窗口 → 主进程（invoke） | `boolean` | 设置页写入开关 |
| `splash:replay` | 主窗口 → 主进程（invoke） | — | 重播 |
| `splash:init` | 主进程 → Splash | `{ theme, reducedMotion? , mode: 'launch' \| 'replay' }` | 初始化参数（也可以用 URL query 传入） |
| `splash:mainReady` | 主进程 → Splash | `{ logoRect, wordmarkRect }` | 可以开始交接 |
| `splash:handoffComplete` | Splash → 主进程 | — | 可以销毁 |
| `splash:abort` | 主进程 → Splash | — | 超时或出错时立即淡出 |

- 通道名可以微调，但必须集中定义（例如放在 shared 的常量或 preload 类型里），并补齐 `window.workingTable` 的类型声明。

### 4.5 `splash.json`

```json
{ "version": 1, "enabled": true, "theme": "light" }
```

- 路径：`app.getPath('userData')/splash.json`。
- 读取：在 `whenReady` 里、打开数据库之前同步读取；文件不存在或损坏时视为 `{ enabled: true, theme: null }`，`theme` 为 null 时用 `nativeTheme.shouldUseDarkColors`。
- 写入：
  - 在现有 `settings:update` 处理函数里（`main.ts` 第 155–162 行附近，紧挨着 `applyWindowTheme` 调用），当 `theme` 变化时顺便写入 `theme` 字段。这是**附加副作用**，不改变该通道的入参、返回值和行为。
  - 启动时数据库打开后，如果 SQLite 中的 theme 和 `splash.json` 不一致，用 SQLite 的值覆盖 `splash.json`（自愈）。
  - 写入要原子化（先写临时文件再 rename），失败只记日志、不抛错。

---

## 5. 边界情况

| 场景 | 行为 |
| --- | --- |
| 用户跳过（点击 / 任意键 / Esc） | 主窗口已就绪：跳过飞入，Splash 整体用 0.25s 淡出，然后照常销毁并发送 `splash:done`。主窗口未就绪：立即跳到主体最后一帧（所有元素到终态），进入呼吸等待；就绪后同样只做 0.25s 淡出，不再飞入 |
| `prefers-reduced-motion: reduce` | 不描线、不飞入、不漂移、不呼吸；直接显示静态最后一帧。至少停留 0.8s 且主窗口已就绪后，用 0.3s 淡出 |
| 初始化超过 10s | 淡入 `Preparing your workspace…` |
| 初始化超过 30s，或初始化抛错 | 主进程发 `splash:abort`，Splash 0.25s 淡出后销毁；之后按现有逻辑显示主窗口或报错，**绝不卡在 Splash 上** |
| `splash.html` 加载失败（`did-fail-load`）或渲染进程崩溃 | 立即销毁 Splash，回退到无 Splash 的原有流程（主窗口 `ready-to-show` 即显示），并让 `splash:getLaunchState` 返回 `active: false` |
| 主窗口渲染进程迟迟不发 `app:rendererReady` | 以 `ready-to-show` 之后 30s 为上限，视为就绪（飞入坐标用兜底常量） |
| 内容区一直没收到 `splash:done` | 渲染进程自身设 30s 兜底，超时后直接显示内容 |
| 开关关闭 | 完全不创建 Splash，`splash:getLaunchState` 返回 `active: false`，主界面按现有方式入场 |

---

## 6. 技术栈与性能约束（技术栈 [实现自定]）

实现模型可以自由选择：独立 `splash.html`（Vite 第二入口）+ 原生 TS + WAAPI，或者 React + motion。但必须满足：

- **首帧**：从 `app.whenReady()` 到 Splash 窗口可见，在中端机器上 ≤ 300ms（以开发机实测为准，在 PR 说明里记录实测值）。
- **体积**：Splash 入口的 JS（gzip 前）建议 ≤ 60KB；如果选 React + motion，需要说明理由并给出实测首帧时间。
- 动画只对 `transform`、`opacity`、`stroke-dashoffset`、`fill`/`stroke` 颜色做动画；不能用会导致布局重排的属性。
- 不能依赖网络。
- 产物路径必须在 asar 打包后仍然可用：生产环境用 `path.join(__dirname, '../dist/splash.html')` 这类相对路径；开发环境用 `VITE_DEV_SERVER_URL + '/splash.html'`。
- 如果新增了 Splash 专用的 preload 入口，必须同步更新 `desktop/scripts/build-electron.mjs`，让它一起输出到 `dist-electron/`。
- Vite 多入口：`vite.config.ts` 的 `build.rollupOptions.input` 增加 splash 入口；`base: './'` 保持不变。

---

## 7. 主界面接力（渲染进程改动）

- 启动时调用 `splash:getLaunchState`：
  - `active: true`：侧边栏正常静态渲染（不能有入场动画，Logo 落点必须稳定）；右侧内容区容器保持 `opacity: 0`，并**暂停**其内部 `Reveal` / `staggerParent` 动画。收到 `splash:done` 后再触发入场（等同于首次挂载时的 `pageVariants` + 区块 `Reveal` 错峰）。
  - `active: false`：行为与现在完全一致。
- 首屏数据（设置、任务、网课）加载完成、`document.fonts.ready` 之后，再等两帧 `requestAnimationFrame`，测量 `[data-splash-anchor]` 元素并发送 `app:rendererReady`。
- 重播（`mode: 'replay'`）**不会**让内容区重新隐藏，也不会重播错峰浮现；收到的 `splash:done` 被忽略。
- 浏览器预览模式（`!window.workingTable`）下，以上逻辑全部跳过。

---

## 8. 设置页

位置：[SyncSettingsPage.tsx](./desktop/src/pages/SyncSettingsPage.tsx) 中「通用与本地备份」区块（约第 347 行）。

- 新增一行「启动动画」：说明文字为「冷启动时播放品牌开场动画」，右侧用现有 `ToggleSwitch` 组件。
- 开关旁边放一个 `.wt-btn-secondary wt-btn-sm` 按钮「重播」（lucide 图标 `Play` 或 `RotateCcw`）。
- 重播流程：用主窗口**当前** bounds 创建 Splash（包括最大化状态），`mode: 'replay'`；主窗口已经就绪，所以 Splash 在 `T_MIN` 后立即交接；飞入终点用重播前现场测量的坐标（主进程向渲染进程请求一次，或者由渲染进程在调用 `splash:replay` 时直接带上 rects）。
- 无论开关是否打开，重播都可用。

---

## 9. 开发预览

- 访问 `http://localhost:5173/splash.html?preview=1&theme=light|dark&ready=<ms>&reduced=0|1`：
  - `ready`：模拟主窗口在多少毫秒后就绪，默认 1500；设为 `-1` 表示永不就绪，用于测试呼吸等待和 10s 提示。
  - `reduced=1`：强制走减弱动画分支。
  - 交接时画布不再变透明，而是显示一个浅色线框，模拟侧边栏 Logo 落点，方便核对飞入终点。
  - 播完后停 1s 自动循环；按 `R` 立即重播；按 `Space` 暂停/继续（如果技术栈方便实现的话）。
- 预览模式下没有 preload，所以 Splash 代码必须在 `window.splashBridge`（或同类 API）不存在时也能独立运行。

---

## 10. 验收清单

1. 冷启动：双击启动 → ≤ 300ms 出现奶油色（或暖炭黑）画布，全程无白闪、无透明闪、无窗口跳位。
2. 完整播放：书描线 → 涂鸦依次画出 → 笔划入写出波浪线 → 陶土橙底晕开 → 字标 → 三段标语（`done.` 为陶土橙）。
3. 交接：Logo 和字标平滑飞到侧边栏左上角，与真实元素像素对齐，叠化过程没有可察觉的「二次跳动」；随后右侧卡片错峰浮现。
4. 深色模式：在 App 里切到深色后重启，Splash 直接以深色开场；交接无明暗闪烁。
5. 跳过：动画过程中任意时刻点击、按键或 Esc 都能按第 5 节的规则正确退出。
6. 减弱动画：开启 Windows「显示动画效果 = 关」后，Splash 只显示静态帧并淡出。
7. 开关：关闭后冷启动不再出现 Splash，主界面入场与现在一致；再打开后恢复。
8. 重播：设置页点「重播」，在当前窗口（含最大化）上方完整演示一次，飞入终点正确。
9. 托盘唤起、`Ctrl+Shift+W`、二次双击 exe 均**不**播放 Splash。
10. 故障注入：手动让 `splash.html` 路径失效 → 应用照常启动；在初始化中人为 `await` 35s → 10s 出提示，30s 自动关闭 Splash。
11. `npm.cmd run typecheck` / `npm.cmd run test` / `npm.cmd run build` 全部通过；`dist/` 中包含 Splash 产物。
12. 画面中没有任何放射状星花图形。

---

## 11. 不在本任务范围内

- electron-builder / NSIS / 便携版 exe 打包配置（用户后续自行处理；本任务只需保证产物路径兼容 asar）。
- 声音。
- 修改 Logo 图形本身。
