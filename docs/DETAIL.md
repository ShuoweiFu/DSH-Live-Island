# DSH Live Island — 实现细节

本仓库是 [DSH Theme Engine](https://github.com/ShuoweiFu/DSH-Theme-Engine) 中灵动岛部分的独立提取；主题引擎的液态玻璃 / 壁纸引擎 / 壁纸本体模块不在此仓库。

## 宿主（host/）

- **`host/island.js`**：`mountIsland(ctx)` 挂载整个岛控制面。
  - **Claude Code 会话（dsh-claude 桥接）的 `/mind` 导图**：Claude 会话的流式助手文本先写在 `~/.dsh/plugins/dsh-claude/sessions/<base64url(session-<id>)>.json` 的 `activities` 里（`kind:'text'`），原生 `assistant/message` 要整轮结束才落盘；宿主每 1.2s 按 mtime/size 低频轮询已知会话的侧车文件，`claudeActivityMindmap()` 取最后一条含 ```mindmap 块的文本 → `record.mindmap = {raw, at}` → `bump()`，灵动岛即时自动展开/显示导图（可用 `DSH_CLAUDE_SIDECAR_DIR` 覆盖目录）。
  - 监听 `session/created / session/disposed / session/event / agent/status / agent/error / subagent/start / subagent/end`，把事件折叠为会话记录（状态、轮次、工具、上下文压力、用量、审批/提问、最近助手消息里的 ` ```mindmap ` 块等），通过 `cachedState()` 输出状态快照。
  - 注册 `/liquid-glass/island/*` HTTP 路由（state/health/capabilities/config/jump/jump-ack/tools/*）。
  - 持久化：`~/.dsh/dsh-island-config.json`（配置）、`~/.dsh/dsh-island-usage.json`（令牌用量）、`~/.dsh/dsh-island-desktop.json`（桌面岛开关/设置信封）。
  - 注册宿主斜杠命令（`ctx.get('commands')`）：`mind` / `see` / `use`。指令文本用 `agent.inject({ role:'user', content:[{type:'text', text:指令}], source:{ kind:'live-island', form:'notice', summary:'…指令' } })` 投递——聊天界面把它折叠成一行「上下文注入 · live-island · …指令」，不再把整段提示词显示成用户气泡；用户自己输入的请求/问题/任务再用 `agent.followup({ source:{kind:'user'} })` 作为普通用户消息显示。两者在同一轮第一步一起交给模型（顺序：指令上下文 → 用户消息）；若 agent 无 `inject` 则退回把指令拼进用户消息。
  - 注册模型工具（`ctx.get('tools')`）：`desktop_screenshot`（截图并返回路径文本）与 `desktop_input`（鼠标/键盘控制，物理像素坐标）。
  - 桌面岛钩子：`desktopSnapshot()` 把 `desktopIsland` 置 false（否则桌面页里同一个 `IslandOverlay` 会隐藏自己）并附带设置信封；`onPerfDemand` / `onDisable` / `onSettings` / `canvas`。
- **`host/island-perf.js`**：PowerShell 5.1 采样进程，加载 LibreHardwareMonitorLib（复制到 `~/.dsh/island-lhm-lib` 并去 `Zone.Identifier`）。输出 CPU Package / Core Max / Core Average、每核负载/温度/电压（`cm: [{n,l,t,v}]`，P-Core 线程合并、E-Core 独立）、GPU 3D 与显存、磁盘温度、磁盘/网络速率、SMTC 正在播放媒体与 `Win32_*` 静态硬件信息。`createPerfSampler()` 按需启动（`perf=1` 时），空闲 20s 自动停止。
- **`host/island-tools.js`**：
  - 截图（CopyFromScreen → `Pictures\DSH-Screenshots`）、管理员探测、SendKeys、鼠标/键盘 `desktopInput`。
  - **桌面级灵动岛**：`startDesktopIsland(getSnapshot, options)` 起一个仅绑定 `127.0.0.1` 的回环 HTTP 服务（托管 `/island.html`、`/island.css`、`/bundle.js`、`/size`、`/state`、`/liquid-glass/island/*` 等），并 spawn 一个 WPF 透明置顶窗 + WebView2 控件（`DSH_ISLAND_WV` 指向缓存好的 `Microsoft.Web.WebView2.Core.dll / .Wpf.dll / WebView2Loader.dll`）。
  - 窗口背景用 `FromArgb(1,0,0,0)`（1/255 黑）而不是全透明：`AllowsTransparency` 分层窗口 alpha 全 0 时会被 Windows 命中测试跳过、点击穿透。页面 CSS 固定 `--island-expanded-w: 640px`、面板 `max-height: 620px`，并按渲染尺寸 `POST /size`；外壳每 250ms 拉 `/state` 按 `uiSize` 调整窗口尺寸、按 `layout.position` 锚定居中/左/右。
- **桌面端固定窗口 + 点击穿透 + 预热（v0.1.1）**：实测 WebView2 每次 resize 会带来 ~250–350ms 的整页重排长帧，是展开动画卡顿主因；外壳改为**固定 720×724 DIP、永不 resize**。页面只上报「灵动岛当前可见矩形」(`island-region`)，外壳 35ms 定时器读 `GetCursorPos`，光标在矩形内才清掉 `WS_EX_TRANSPARENT` 恢复交互，否则整窗点击穿透到桌面，并同步合成 `mouseenter/mouseleave` 给页面。面板首次绘制也有 ~200ms 冷启动成本，页面挂载后先在 `data-island-booting`（opacity 0.01）下自动展开再收回一次完成预热，之后首次悬停即可顺滑播放弹簧动画（实测最差帧 250–350ms → 50–80ms）。
- **桌面端稳定窗口宽度（v0.1.1）**：收起态窗口宽度改为**只增不减**（16px 量化，上限 720 DIP=展开宽度），并在页面 CSS 里按 `data-position` 把岛锚在窗口左/右 40px，使左/右/居中布局在窗口比内容更宽时仍精确对齐。这样多任务轮询切标题、CPU 数字变化、3s 心跳刷新都不会再触发 WPF/WebView2 反复 resize（实测双会话轮询 + 每 ~700ms 状态更新 12s 内窗口尺寸保持不变）；展开仍一次性到 720×H。桌面页同时停掉展开面板里的 `py-island-thinking-pulse` 透明度循环动画。
- **桌面端性能优化（v0.1.1）**：WPF 外壳不再用 `DispatcherTimer` 每 250ms 在 UI 线程同步请求 `/state`；改为由页面在测量完成后经 WebView2 `postMessage` 推送 `{type:'island-size'|'island-anchor'}`，外壳事件驱动地调窗（`add_WebMessageReceived`）。页面用 `offsetWidth/offsetHeight` 测量最终布局尺寸（不受展开弹簧 transform 影响），**打开时窗口只 resize 一次**不再随动画抖动。回环 `/liquid-glass/island/state` 实现与真实 DSH 路由一致的 `wait=1&since=` 长轮询（经 `options.waitForChange` → `waitForRev`），页面空闲时不再每 ~700ms 重渲染整棵岛。桌面页额外关闭 `backdrop-filter`（透明窗口后无内容可模糊）及逐帧重绘 `box-shadow` 的呼吸动画（orb / dot / signal），只保留 transform/opacity 合成动画。`DSH_ISLAND_WV_UD` 可覆盖 WebView2 用户数据目录（测试隔离用）。
- **`host/island-desktop-page.js`**：桌面窗口加载的独立页面。内联一套迷你 React 兼容运行时（`createElement` / `Fragment` / hooks / `Component` 占位 + DOM reconciler、事件映射、SVG 属性转换）和假的 `ctx`，从 `/state` 读整份设置写入 `localStorage`，动态加载 `/bundle.js`（就是 `client/client.js`），调用插件 `apply(ctx)` 并挂载 `shell.overlay` 注册的 `IslandOverlay`。**桌面端与软件内用同一份组件/DOM/CSS**。设置信封变化时 `location.reload()` 重新挂载；页面内 `localStorage.setItem(STORAGE_KEY, …)` 被拦截后回写宿主。
- **`host/island-canvas.js`**：画板存储 `~/.dsh/island-canvases/*.json`（PNG dataURL）；`handleCanvasOp(op, payload)` 处理 `list / create / get / save / delete / import / export / open`；本地打开/另存为通过 `powershell -Sta` 调 `Microsoft.Win32.OpenFileDialog / SaveFileDialog`；`openCanvasWindow()` 起一次性回环服务 + WPF WebView2 窗口（标题「灵动岛画板」），尺寸 = DSH 窗口的一半（软件版由客户端上报 `screenX/outerWidth`；桌面版由宿主查 `Get-Process 'DeepSeek Harness'` 主窗口矩形）。
- **`index.js`**：`export const name = 'live-island'; export const inject = ['webServer'];`，`apply(ctx)` 调用 `mountIsland(ctx)` 并在 `ctx.effect` 清理时逐个 dispose。

## 客户端（client/src/）

构建：`scripts/build-client.mjs` 按顺序拼接 `_prologue`, `00-core`, 八语 `02-locale*`, `07-styles`, `11-ui`, `16-island`, `20-apply`, `_epilogue` 为 `client/client.js`，同时从 `07-styles.js` 抽出 `CSS` 模板输出 `client/island-desktop.css`（`--check` 同时校验两者）。

- **`00-core.js`**：`API = "/liquid-glass"`、`STORAGE_KEY = "dsh-liquid-glass.settings.v3"`、`ISLAND_SETTINGS_DEFAULTS`、`normalizeIslandSettings()`（只归一化岛相关键，保留共享存储里主题引擎的其它键）、`readIslandSettings / persistIslandSettings`。
- **`16-island.js`**：全部岛组件与投影逻辑：`islandPerfView` / `IslandPerfCard`（简版 / 详版 / 每核网格）、`IslandPluginCards`（顺序：番茄时钟、签到、通知、画板、娱乐、提权、…、最底部思维导图）、`IslandPomodoroCard`、`islandAudioView`（收起态 `.lg-island-audio-wave` 音柱）、`IslandCheckinCard`、`IslandMindmapCard` + `islandParseMindmap` / `IslandMindTree`（解析专属 mindmap 格式，WPS 风格脑图渲染：`islandMindLayout` 隐藏测量节点尺寸后布局，根主题居中 + 一级分支左右均分着色 + 子分支逐级展开 + SVG 三次贝塞尔曲线连线；节点 `.li2-mw-*` 圆角渐变色块）、`IslandNoticeCard`、`IslandCanvasCard`（画板管理）、`IslandArcadeCard`（扫雷/翻牌/成语接龙）、`IslandElevateCard`（桌面岛开关）、`createIslandHostClient`（轮询 `/liquid-glass/island/state?wait=1&since=…`）、`islandMaterialConfig`（材质变量，含 `islandCustomBackground(customColor)` 占位极光算法）、`islandLayoutConfig`、`islandThemeConfig`、`makeIslandOverlay`、`registerIsland`。
  - `/mind` 局部展开：`statusRows` 行携带 `mindmap: {raw, at}`；新导图出现（`lastMindRef` 变化）→ `mindOnly=true` + `pinned=true`，抽屉只渲染 `li2-mind-only` 面板（导图树 + `×` 收起），不显示完整面板；收起后手动展开是完整面板，思维导图卡片在底部（需滚动）。
  - 动画让路：`expanded / mindOnly` 变化时写 `window.__lgIslandBusyUntil = Date.now() + 680`。
- **`20-apply.js`**：`apply(ctx)` —— 设置存储（`useSyncExternalStore` + `setSettings` 归一化/持久化）、locale（`ctx.get("locale")`）、注入样式、`PluginMarket`（含市场底部开发者工具：开关 + `ISLAND_DEV_PROMPT` 提示词 + 复制按钮）、`IslandSettingsPanel`（灵动岛 tab：主题 / 天气城市 / 材质与自定义背景颜色 / 布局；插件市场 tab）、注册 `main`（key `live-island`）与 `sidebar.panellist`、调用 `registerIsland(ctx, deps)`。
- **`07-styles.js`**：样式（岛 v2-v7、插件卡片、画板管理列表、WPS 风格思维导图（`.li2-mw-*`）、市场与开发者工具、设置页控件等）。提取仓库里附带一条重置：`pre, pre code, code, kbd, samp { color: revert !important; }`，抵消原主题引擎的全局代码配色规则。

## 生命周期 / 数据流

1. DSH 宿主事件 → `host/island.js` 记录 → `cachedState()`（`rev` 递增）。
2. 客户端 `createIslandHostClient` 长轮询 `/liquid-glass/island/state` → `IslandOverlay` 渲染（软件内 `shell.overlay`）。
3. 开启桌面岛：客户端 POST `/island/tools/desktop-island {on:true, settings:信封}` → 宿主 spawn WPF+WebView2 → 页面 `/island.html` 加载 `/bundle.js` + `/island.css` 渲染同一套 `IslandOverlay`；软件内岛检测 `hostState.desktopIsland === true` 自动隐藏。
4. 设置同步：客户端 `desktopSettingsKey = { settings, layout, theme }` POST `/island/tools/desktop-settings` → 宿主写入 `/state.settings` → 桌面页发现信封变化重载。

## 测试

- `tests/island.test.mjs`：宿主状态折叠、配置归一化、用量计价、`mountIsland` 路由、性能采样归一化、导图提取、`/mind /see /use` 命令与工具注册。
- `tests/island-client.test.mjs`：把 `16-island.js` 放进 vm 沙箱直接测投影与工具函数。
- `tests/locale.test.mjs`：八语字典键集合/顺序/占位符一致（704 键）与 `locale/*.json` 元数据。

## 液态玻璃背景：ShuoweiFu/liquid-glass-js（v.26.12.24）

灵动岛（软件内与桌面 WebView2 页共用同一份 `client/client.js`）的玻璃背景改为直接用 [liquid-glass-js](https://github.com/ShuoweiFu/liquid-glass-js) 的 WebGL2 着色器绘制：

- **随仓库分发**：`client/liquid-glass-js/` 是 `liquid-glass-js` v1.1.0 `src/*.js` 原样副本（保留 Apache-2.0 `LICENSE` / `NOTICE`），不依赖主题引擎模块。
- **宿主静态路由**：`host/island.js` 注册 prefix 路由 `GET /liquid-glass/island/lgj/<file>.js`（只允许 `/^[a-z0-9-]+\.js$/i`，`text/javascript`、`no-store`），桌面回环 `desktopRequestHandler` 有同样的 `/liquid-glass/island/lgj/` 分支；客户端用 `import("/liquid-glass/island/lgj/index.js")` 动态加载，失败时只告警并保留原 CSS 玻璃背景。
- **`19-island-liquid.js`**：`islandLiquidPaint(canvas, theme, material)` 画一张 512×320 极光贴图作为 `setWallpaperCanvas` 源（深色加色发光、浅色 source-over 保留色相，`customColor` 为主色）；`islandLiquidMaterialValues(settings)` 把 `islandMaterial` 映射成 `{blur, flow, sat, dim}`（`blur*0.45` 上限 16、`flow=0.45+highlight*1.1`、`sat=saturation`、`dim=(1-opacity)*0.8+(brightness<1?(1-brightness)*0.6:0)`）；`IslandLiquidBackdrop` 创建不进 React 树的 host div，收起时挂进 `.lg-island-pill.lg-island-compact`，展开时挂进 `.lg-island-drawer .lg-island-drawer-inner`（覆盖 46px 顶栏 + 面板），`createLiquidCanvas({container: host})` + `setUpscale({mode:"off"})` + `setTargetFps(30)` + `start()`，`pointermove` 转发 `setMouse`，页面隐藏 `setPaused("hidden", …)`，卸载时 `dispose()`；首帧后给 `.lg-island-root` 加 `lg-island-liquid-on`。
- **样式**：`07-styles.js` 末尾的 `.lg-island-liquid-host*` 规则把 host `position:absolute; z-index:0`，面板 host 用 `top:-46px` 覆盖顶栏；`liquid-on` 时把胶囊/展开皮肤/面板背景与 `backdrop-filter` 强制透明，只保留内容层 `z-index:1`，并在展开时去掉紧凑胶囊内阴影避免空心残影。
- **构建**：`scripts/build-client.mjs` 的 `PARTS` 在 `11-ui.js` 后加入 `19-island-liquid.js`。
- 实测（Chromium 加载桌面页 + standalone 包）：深/浅主题收起胶囊与展开面板均由液态画布绘制，`<canvas data-liquid-glass>` 尺寸随容器（596×46 / 768×798），面板背景计算值 `rgba(0,0,0,0)`；`/ljg/index.js` 返回 `text/javascript`，无脚本错误。

## 自定义壁纸（对齐 DynamicIsland/settings.py + ui.py，v.26.12.25）

- **宿主存储** `host/island-background.js`：上传图片以 dataURL 保存在 `~/.dsh/island-background.json`（PNG / JPG / WebP / GIF / BMP，≤20 MB，写入前校验 dataURL 与尺寸，rev 每次更新变化）；`readBackgroundMeta()` / `backgroundImage()` / `saveBackground()` / `clearBackground()` 供软件内路由与桌面回环共用（`DSH_ISLAND_BACKGROUND_PATH` 可覆盖路径用于测试）。
- **路由**：`POST /liquid-glass/island/tools/background`（`{op:"set", dataUrl, name, width, height}` / `{op:"clear"}`），`GET /liquid-glass/island/background`（元数据），`GET /liquid-glass/island/background/image?v=<rev>`（图片二进制，`no-store`）；桌面回环 `desktopRequestHandler` 同样提供后两个 GET。
- **几何** `islandWallpaperRects()`（`16-island.js`）逐行移植 Python `background_rects()`：填充裁切 `scale=max(vw/iw, vh/ih)`、完整适应 `scale=min(...)`，再乘 `zoom 1..4`；`anchorX/anchorY` 为原图归一化裁切中心，边界夹取；窗口尺寸变化时可见范围围绕同一中心扩大/收缩。单测覆盖 cover / contain / 边界 / zoom。
- **展开尺寸跟随壁纸** `islandWallpaperExpandedSize()`：按图片宽高比在宽 360–640、总高 360–666 内取最大等比尺寸（16:9 → 640×360，面板上限 314px；竖图 → 375×666），通过 `--island-expanded-w` / `--island-panel-max-h` 写到岛根节点；桌面页与软件 CSS 都改为读这两个变量。
- **客户端渲染** `IslandLiquidBackdrop`（`19-island-liquid.js`）新增图片层与压暗层：收起挂胶囊、展开挂抽屉（沿用已有 host 生命周期与 ResizeObserver）；`<img>` 用实测几何铺入 host，暗层按 `dim 0..90%` 只覆盖图片矩形；自定义壁纸激活时隐藏并暂停 liquid-glass-js canvas，切回其他材质恢复。`lg-island-liquid-host--custom` 提供玻璃底色作为「完整适应」留白与图片加载失败回退；`liquid-on` 时透明化岛表面并去掉 backdrop-filter。
- **设置 UI** `IslandWallpaperControls` / `IslandBackgroundCropDialog`（`16-island.js`，主项目与提取仓库设置面板共用）：材质选「自定义壁纸」后显示选择/更换/清除图片、缩放方式、压暗、裁切缩放与「调整保留区域…」——弹窗等比展示原图，实线框=收起态、虚线框=展开态，拖动移动裁切中心、滚轮缩放（1.12^steps，1..4×），重置/取消/确定。设置字段 `islandMaterial.background`（`present/rev/name/width/height/fit/dim/zoom/anchorX/anchorY`）经 `03-settings.js` / `00-core.js` 归一化并随桌面设置信封同步。
- 八语字典 +22 键（704 → 726）。实测 mock：16:9 测试图 cover 模式收起胶囊 497×38 与展开 640×359 均按中心裁切绘制、`--island-expanded-w:640px` / `--island-panel-max-h:314px` 生效、面板背景透明且 backdrop-filter=none；contain 模式胶囊内图片按比例居中（68×38）四周透出玻璃底色；桌面回环 `/background/image` 正确返回图片。

### 动态壁纸（GIF / 动态 WebP / MP4 / WebM，v.26.12.25）

- **上传**：`islandMaterial.background.kind` 区分 `image` / `video`；图片与视频都经 FileReader → dataURL → `POST /liquid-glass/island/tools/background`（≤40 MB；`host/island-background.js` 白名单 `image/(png|jpeg|jpg|webp|gif|bmp)` 与 `video/(mp4|webm)`）。视频先在客户端用临时 `<video>` 读 `videoWidth/videoHeight`。
- **渲染**：`IslandLiquidBackdrop` 在 host 内同时创建 `<img>` 与 `<video muted loop autoplay playsinline preload="auto">`，按 `background.kind` 切换显示（`lg-island-liquid-host--media-video`），共用同一套 `islandWallpaperRects` 几何与压暗层；`loadeddata/canplay` 后置 `opacity:1` 并 `play()`，页面不可见或切回其他材质时自动 `pause()`。GIF / 动态 WebP 走 `<img>` 原生动画。
- **Range**：`sendBackgroundImage()` 处理 `Range: bytes=…` 返回 206 + `Content-Range` / `Accept-Ranges: bytes`（DSH 路由与桌面回环共用），保证视频循环播放与内部 seek；`GET /liquid-glass/island/background/image` 同时返回图片/视频。
- **裁切选择器**：视频壁纸用 `<video>` 预览（静音循环），拖动/滚轮逻辑与图片一致。
- 实测：2 秒 640×360 测试 MP4（16KB）通过 mock 桌面页加载，`readyState=4`、`paused=false`、`currentTime` 持续前进并循环；收起胶囊 497×38 与展开 640×359 均正确铺放，标题轮询宽度变化时视频/暗层同步跟随。

## 锁屏风时钟、峰谷时倒计时、隐藏壁纸桥接、官网悬停预览（v.26.12.25）

- **锁屏风时钟**：展开面板 `.li2-console-clock` 改为日期在上、时间在下；`HH:MM` 用 `li2-console-time-main`（58px / 字重 200 / 纵向 `scaleY(1.1)` / 渐变玻璃 `background-clip:text`），秒数用小号 `li2-console-time-sec`；浅色主题切深色渐变。参考用户提供的 iPhone 锁屏图。
- **峰谷时**：`islandPeakSchedule(date)` 返回 `{peak, nextMinutes}`（北京时间：工作日 00:30–08:30 与周末全天谷时；周五 23:xx → 周六 00:00 转谷时；周末 → 周一 00:30 转峰时；工作日 00:00–00:30 为峰时）；`islandPeakWaitText()` 输出 `21m` / `3h55m`。chip 显示 `峰时/谷时 · 倒计时`，title/提示文案用新增 `islandPeakHint`（八语 +1 键，727→728）。
- **隐藏桥接 DSH-Wallpaper-Engine**：仅当材质为「自定义壁纸」且未上传任何文件时启用（设置里不新增任何项、不出现文案）：
  - `IslandLiquidBackdrop` 每 700ms 检测页面：① 完整 DSH-Theme-Engine 的 Web 壁纸 `iframe.lg-web-frame`（`html[data-lg-web=on]`）；② `DSH-Wallpaper-Engine` (elysia) 的 `.we-layer` / `body[data-we-wallpaper]`（Scene/Web/Video）；③ 完整引擎的实时 `canvas[data-liquid-glass]`（内置液态玻璃、Wallpaper Engine Scene 经 WebWallGL 合成、Video/图片）。
  - Canvas/Video/Image 源：在 host 内建 2D 镜像画布，每 ~33ms `drawImage` 按 cover 裁切缩放绘制（`islandWallpaperRects`），并暂停 liquid-glass-js canvas；Web 源：在 host 内镜像同源 `iframe`（sandbox 一致、转发 `wpProps`），叠 22% 压暗。
  - 恢复/卸载时清理桥接层、清空类名并恢复 liquid 渲染；主题引擎不存在时保持原极光/液态回退。
  - 浏览器验证：注入 fake `canvas[data-liquid-glass]` 外部实时画布后，收起胶囊 472×38 / 展开 640×665 均镜像出实时像素（`lg-island-liquid-host--bridge-canvas`，liquid canvas `display:none`）；注入 `iframe.lg-web-frame` 后 `--bridge-web` 镜像 iframe 正常显示。
- **官网预览悬停展开**（`site/index.html`）：`.mock-wrap` 预留高度，面板绝对定位 `top:50px`；默认透明隐藏，`:hover` / `:focus-within` 时展开（0.42s 弹簧）；移开收起；`@media (hover:none)` 与窄屏直接展示面板；无点击弹窗。
