# WorkingTable 个人学习工作面板

集成**学习通作业抓取**、**多来源 Deadline 管理**与 **B 站网课进度精准追踪**的纯本地 Windows 桌面工作面板（Electron + React + TypeScript + SQLite + Chrome/Edge Manifest V3 扩展）。

---

## 核心功能亮点

1. **作业与 DDL 管理（总览看板 + 作业与 DDL 视图）**
   - 支持手动录入、编辑、删除、子任务拆解与**列表 / 月度日历视图切换**。
   - **24h / 48h / 72h 紧迫度分级与排序**：
     - `≤ 24 小时`（含已逾期）：红色 · 高优先级
     - `24 ~ 48 小时`：橙色 · 中优先级
     - `48 ~ 72 小时`：天蓝色 · 低优先级
     - `> 72 小时`：绿色 · 充裕
   - **未定截止时间特别提醒**：未设置 DDL 的任务使用紫色虚线边框、`未定 DDL · 需留意` 标签与快捷「补充 DDL」按钮标出，并在页顶与总览页单独汇总提醒。

2. **学习通作业同步（浏览器扩展联动）**
   - 在学习通「我学的课」页面点击扩展图标，自动跨 iframe 扫描课程列表并支持勾选想同步的课程（记住选择状态），一键带节流拉取全部选中课程的作业与 DDL；进入单门课的作业列表页也支持直接同步当前页。
   - 按 `source + externalId` 自动去重更新，并保留本地已勾选的「已完成」状态。

3. **B 站网课中心（白名单追踪 + 一键续播）**
   - 支持粘贴 B 站分P链接、`ugc_season` 合集链接、`b23.tv` 短链或手动录入目录；也可在 B 站视频页点击扩展弹窗「一键加入网课」。
   - **白名单机制**：扩展仅对已加入网课的 BV 号回传观看秒数，日常刷娱乐视频互不打扰；单集进度 `≥ 90%` 自动标为已完成，并支持手动打勾。
   - 点击「继续观看 / 续播」打开 B 站视频页，由 B 站自带的跨平台自动续播恢复观看位置；本地仍完整保留观看时间记录，并统计总学时与剩余学时。

4. **系统托盘常驻、可开关本地同步服务与 JSON 备份**
   - 关窗默认缩入 Windows 系统托盘，支持 `Ctrl + Shift + W` 快速呼出/隐藏。
   - 桌面端「同步与设置」与系统托盘右键菜单均可随时**开启 / 关闭**本地同步服务（`127.0.0.1:23845`，Bearer Token 鉴权），关闭后立即释放端口；各平台适配器也可独立开关。
   - 所有数据保存在本地 SQLite，支持一键**导出 / 导入 JSON 备份**。
   - 动画与美术视觉插槽已统一保留在 [POLISH_HOOKS.md](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/POLISH_HOOKS.md)，方便后续单独补充动效与插画。

---

## 目录结构

- `shared/` (`@workingtable/shared`)：共享类型、时间/紧迫度工具与同步协议常量
- `desktop/` (`@workingtable/desktop`)：Electron 主进程（`sql.js`、本地 HTTP 同步服务、B 站解析、托盘）与 React Bento 界面
- `extension/` (`@workingtable/extension`)：Chrome / Edge Manifest V3 同步扩展（课程扫描、学习通解析、B 站播放进度脚本）

---

## 启动与使用

> Windows PowerShell 默认可能禁用 `.ps1` 脚本执行策略，命令行请使用 `npm.cmd`。

### 方式一：双击一键启动（推荐日常使用）
直接双击根目录的 [start-workingtable.bat](file:///c:/Users/Administrator/Desktop/Learning/WorkingTable/start-workingtable.bat)，即可直接启动已构建好的桌面客户端（无命令行窗口残留）。

### 方式二：命令行开发 / 启动
```powershell
# 安装依赖（首次使用）
npm.cmd install

# 构建全部工作区（shared / desktop / extension）
npm.cmd run build

# 启动生产模式桌面端
npm.cmd run start:desktop

# 启动热更新开发模式桌面端
npm.cmd run dev:desktop

# 运行全仓类型检查与自动化测试
npm.cmd run typecheck
npm.cmd run test
```

### 加载配套浏览器扩展
1. 确保执行过 `npm.cmd run build`，生成完整的 `extension/dist/` 目录。
2. 在 Chrome 或 Edge 打开 `chrome://extensions/`（或 `edge://extensions/`），开启右上角 **开发人员模式**。
3. 点击 **加载已解压的扩展程序**，选择 `WorkingTable\extension\dist`（如果更新了代码，在扩展卡片点一下 **刷新** 即可）。
4. 打开桌面端进入 **同步与设置**，确保 **本地同步服务开关** 为开启状态，复制 **本地鉴权 Token**。
5. 点击浏览器右上角 **WorkingTable Sync** 扩展图标 → 点 **设置** → 粘贴 Token 并点 **保存配置**，即可开始连接与同步。
