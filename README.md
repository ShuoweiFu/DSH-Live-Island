# DSH Live Island · 灵动岛

**从 [DSH Theme Engine](https://github.com/ShuoweiFu/DSH-Theme-Engine) 提取出来的独立 DeepSeek Harness 插件**：只保留灵动岛（Dynamic Island）本体，不依赖主题引擎的液态玻璃 / 壁纸 / 壁纸引擎模块。

软件内（DSH 页面）与桌面版（系统级置顶悬浮窗）渲染的是**同一份客户端包、同一套组件与样式**，桌面窗口只是一个透明的 WebView2 外壳，页面由宿主回环服务托管。

## 功能

| 模块 | 说明 |
| --- | --- |
| **灵动岛投影** | 折叠胶囊 + 展开控制台：会话状态、多任务轮询（`1/N`）、审批 / 提问快捷操作、上下文用量、天气与时钟、专注计时 |
| **性能监控** | LibreHardwareMonitor 真实温度；CPU / GPU 3D / 显存 / 内存 / 网络 / 磁盘读写；**点 CPU 展开每核占用率、每核温度与每核电压** |
| **可选插件**（插件市场） | 番茄时钟、性能监控、音频监控（只在收起胶囊显示动态音柱）、每日签到、思维导图、通知摘要、画板、提权至系统、娱乐（扫雷 / 翻牌记忆 / 成语接龙） |
| **开发者工具** | 插件市场底部的小开关 + 可一键复制的 AI 提示词（说明 `islandPlugins` 键、`dsh-island-plugins` 导入格式、斜杠命令与 `--island-*` 变量） |
| **斜杠命令** | `/mind <请求>`：先让 AI 输出 ` ```mindmap ` 代码块（`# 根主题` + 缩进 `- 子节点`），并让灵动岛**只展开显示思维导图**；`/see [问题]`：让 AI 用 `desktop_screenshot` 看桌面；`/use <任务>`：让 AI 用 `desktop_input` 操控鼠标键盘 |
| **桌面级灵动岛**（提权至系统） | 置顶透明 WPF + WebView2 窗口；悬停展开 / 点击收起 / 多任务轮询；位置（居中 / 左 / 右）与缩放跟随设置；桌面页与软件内完全同一套 UI |
| **画板** | 岛内只做管理（画板列表、新建、本地打开、另存为、删除）；绘制在独立 WebView2 窗口中打开，窗口大小为 DSH 窗口的一半 |
| **材质与主题** | 深 / 浅主题（auto 跟随 DSH）；岛背景统一由内置的 [ShuoweiFu/liquid-glass-js](https://github.com/ShuoweiFu/liquid-glass-js) WebGL2 液态着色器实时绘制（`client/liquid-glass-js/`，动态 `import()`，失败时回退原 CSS 玻璃）；**自定义壁纸**（材质模式「自定义壁纸」）：上传图片或动态壁纸（GIF / 动态 WebP / MP4 / WebM，≤40MB；存宿主 `~/.dsh/island-background.json`，软件内与桌面岛共用），支持填充裁切 / 完整适应、背景压暗 0–90%、裁切缩放 1–4×、拖拽/滚轮可视化选择保留区域；视频静音循环播放（支持 Range 分片），展开宽高按壁纸宽高比在 640×666 内自适应。透明度 / 模糊 / 饱和度 / 亮度 / 高光 / 颗粒映射到着色器参数，`customColor` 作为极光主色 |
| **动画优先** | 岛展开 / 收起期间壁纸渲染器（若同时安装主题引擎）自动让路约 0.7s；抽屉动画只走合成层（transform/opacity） |
| **八种语言** | 简体中文、English、日本語、Deutsch、Español、Français、Português、Русский |

## 安装

要求：Windows、DSH 桌面版、Node ≥ 20（仅构建时需要）。

```powershell
# 1) 打包或直接用源码目录
npm pack                                    # 生成 dsh-live-island-0.1.0.tgz
# 2) 在 DSH 里让 plugin_manager 安装（target 填 tgz 或本目录绝对路径）
plugin_manager install_bundle target="D:\Deepseek\DSH-Live-Island"
```

安装后刷新页面 / 重启 DSH。侧栏会出现 **灵动岛** 面板（设置 + 灵动岛插件市场）。

> 与 DSH Theme Engine 共存：两个插件共用 `localStorage['dsh-liquid-glass.settings.v3']`（本插件只读写 `island*` 等岛相关键，保留其它键），路由沿用 `/liquid-glass/island/*`。若两个都装且都开了灵动岛，会出现两个岛——保留一个即可。

### 可选依赖（按需自动探测）

- **性能监控真温度 / 电压**：需要本机的 LibreHardwareMonitor DLL（主项目默认会从 `LibreHardwareMonitor.Windows.Forms` 目录或常见路径探测，缓存到 `~/.dsh/island-lhm-lib`）。找不到时其余指标照常显示，每核详情显示「暂无每核数据」。
- **桌面级灵动岛 / 画板窗口**：需要系统自带的 WebView2 Runtime 与 WebView2 SDK 三个 DLL（自动从 `C:\Program Files\Huawei\PCManager` 等目录复制到 `~/.dsh/island-webview-lib`，也可用环境变量 `DSH_WEBVIEW2_DIR` 指定）。

## 常用命令

```powershell
npm run build:client   # 从 client/src 重建 client/client.js 与 client/island-desktop.css
npm run check          # 校验产物是否与源码同步
npm test               # 宿主岛状态机 / 客户端投影 / 八语字典测试
```

- 改 `client/src` → `npm run build:client` 后刷新页面。
- 改 `index.js` / `host/*` → 重启 DSH。

## 目录结构

```
index.js                    宿主入口：mountIsland(ctx)
cordis.patch.yml            dsh bundle patch（id: live-island）
host/
  island.js                 岛状态折叠、HTTP 路由、桌面岛/画板/命令/工具接线
  island-perf.js            LibreHardwareMonitor + SMTC + 计数器采样（含每核）
  island-tools.js           回环状态代理、桌面 WebView2 外壳、截图/按键/鼠标
  island-canvas.js          画板存储、原生文件对话框、独立画板窗口
  island-background.js      自定义壁纸图片存取（~/.dsh/island-background.json）
  island-desktop-page.js    桌面岛页面（迷你 React 运行时 + 复用真实客户端包）
client/
  client.js                 构建产物（单文件经典脚本）
  island-desktop.css        构建产物（岛样式，桌面页直接 link）
  src/
    00-core.js              常量、设置默认值与归一化
    02-locale*.js           八语字典
    07-styles.js            样式（含岛与插件市场）
    11-ui.js                Switch / Slider / Row
    16-island.js            灵动岛全部 UI 组件与投影
    19-island-liquid.js     液态玻璃背景（liquid-glass-js 挂载与极光贴图）
    20-apply.js             apply(ctx)：设置面板、插件市场、注册覆盖层
  liquid-glass-js/          随仓库分发的 ShuoweiFu/liquid-glass-js 源码（Apache-2.0）
scripts/build-client.mjs    拼装 client.js + 提取 island-desktop.css
site/index.html             GitHub Pages 落地页（单文件静态站）
tests/                      测试
docs/DETAIL.md              实现细节文档
```

## 路由（宿主）

| 路由 | 说明 |
| --- | --- |
| `GET /liquid-glass/island/state` | 岛状态快照（`perf=1` 按需启动硬件采样；`wait=1&since=` 长轮询） |
| `GET /liquid-glass/island/health` · `/capabilities` | 健康检查与能力清单 |
| `GET /liquid-glass/island/lgj/<file>.js` | liquid-glass-js 静态 ES 模块（仅白名单文件名，`text/javascript`） |
| `GET/POST /liquid-glass/island/tools/background` | 自定义壁纸元数据 / 上传（`op:"set"`，≤20MB dataURL）或清除（`op:"clear"`） |
| `GET /liquid-glass/island/background` · `/background/image` | 当前壁纸元数据（rev / 宽高 / 名称）与图片二进制（桌面回环同样提供） |
| `GET/POST /liquid-glass/island/config` | 岛配置读写 |
| `POST /liquid-glass/island/jump` · `/jump/ack` | 会话跳转代理与确认 |
| `GET/POST /liquid-glass/island/tools/desktop-island` | 桌面级灵动岛开关与状态 |
| `POST /liquid-glass/island/tools/desktop-settings` | 网页端同步设置给桌面岛 |
| `POST /liquid-glass/island/tools/canvas` | 画板 `list / create / get / save / delete / import / export / open` |
| `POST /liquid-glass/island/tools/screenshot` · `/sendkeys` · `/admin` | 截图 / 发送按键 / 管理员探测 |

## 文档与网站

- 实现细节：[docs/DETAIL.md](docs/DETAIL.md)
- 网站：`site/index.html` 为单文件静态落地页（浅 / 深色切换、无外部依赖），可在仓库 Settings → Pages 选择部署 `site/` 目录（已附 `.github/workflows/pages.yml`）。

## License

Apache-2.0（见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)）。灵动岛代码提取自 [ShuoweiFu/DSH-Theme-Engine](https://github.com/ShuoweiFu/DSH-Theme-Engine)；`client/liquid-glass-js/` 为 [ShuoweiFu/liquid-glass-js](https://github.com/ShuoweiFu/liquid-glass-js) 的随仓库分发副本（Apache-2.0，见该目录 `LICENSE` 与 `NOTICE`）。
