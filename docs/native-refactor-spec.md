# 秘境星仪 v2.0.0 原生重构规格（Electron → C# + WebView2）

> **状态：v2.0.0 已完成（历史）、v2.1.0 已交付（历史）；当前版本 v2.1.1 已交付**——原生宿主、构建/打包脚本、MSI 安装包与自绘向导 EXE 安装引导程序均已落地。v2.0.0 与 v2.1.0 的交付物与正文保留为历史；v2.1.1 的变更、构建核验与产物清单见文末「v2.1.1 更新记录」。
>
> **v2.1.1 最终交付物**：`release/秘境星仪-2.1.1-x64.msi`（1,511,424 字节，约 1.44 MB / 1.43 MiB，SHA256 `045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA`）；`release/秘境星仪-2.1.1-x64-安装.exe`（1,688,576 字节，约 1.61 MB / 1.60 MiB，SHA256 `D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9`，带金色图标、760×476 自定义安装向导，内嵌同一份 MSI，支持 `/quiet` `/passive` `/norestart`、`--extract <目录>`、`--sha256`、`--help`）。`dist\秘境星仪\` 30 个文件共 2,444,230 字节（约 2.33 MB），宿主 exe 392,704 字节。ProductCode `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`，UpgradeCode 沿用 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`（`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`，支持从 1.x / 2.0.0 / 2.1.0 直接升级）。
>
> **构建顺序（v2.1.1）**：`scripts/build-native.ps1` → `scripts/build-msi.ps1` → `scripts/build-setup.ps1` → `node scripts/verify-setup.js`（27 项核验，输出 `SETUP_VERIFY_OK`）；可选 `node scripts/smoke.js`（21 项必需检查，`SMOKE_OK`）与 `node scripts/perf.js`（约 60 s，`PERF_OK`，性能基准沿用 2.1.0）。
>
> **v2.1.1 新特性索引**：主题星盘自定义光标（独立浏览器预览 `html.mj-custom-cursor` 自绘星盘光标，基础区域 `cursor: none`，四套主题 data-URI SVG 星盘，交互控件 `var(--mj-cursor-pointer)`、文本输入 `text`、`#loader` 始终 CSS 星盘；空闲 3.6 s 由 `html.mj-cursor-idle` 交还 CSS 静态星盘、唤醒时抬升星环 alpha ≥0.85 再撤回；恢复系统指针覆盖出窗 / 失焦 / 页面隐藏 / 拖拽出窗松手 / 碎屏退出）；宿主模式绝不隐藏系统指针，仅 `cursor.interactive`（桌面层且命中 `panel.HitRects` 交互区）时在 `#mj-fx-canvas` 叠加 30 px 主题星盘并跳过空闲淡出、点击可唤回；`InputForwarder` `cursor` 消息新增 `interactive`，preload 四参数转发 `onCursor(x, y, inside, interactive)`；smoke 必需检查 19→21（`fxCursorThemeOk`、`fxCursorHostNoHideOk`）；版本 2.1.1 与新 ProductCode。
>
> **v2.1.0 新特性索引（历史）**：启动加载排版（「秘境星仪 / 正在唤醒神圣几何法阵...」）；`app/fx.css` + `app/fx.js`（鼠标拖尾 / 微准星、点击特效、`#mj-fx-canvas`、空闲休眠）；首次启动引导卡片 `#mj-onboard` 与 `?` 按钮 `#btn-guide` 重播；宿主 → 页面消息 `cursor` / `clickEffect` / `exitShatter` 与页面 → 宿主 `exitShatterDone`，宿主 `Exiting` 谓词与 3000 ms 兜底；preload `hitRects` 纳入引导卡片；安装引导程序自绘向导 UI 与真实退出码（0 / 3010 / 1641 / 1602）；版本 2.1.0 与 ProductCode `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`。
>
> **v2.1.0 历史交付物（已由 2.1.1 取代）**：`release/秘境星仪-2.1.0-x64.msi`（1,503,232 字节，约 1.43 MB，SHA256 `FEC8CBFD9132C728BB3900239F2FBDF4874E677F351C3A245E4F942C23040AD2`）；`release/秘境星仪-2.1.0-x64-安装.exe`（1,680,384 字节，约 1.60 MB，SHA256 `9213D74A3A02AC00968A1511D598A20E855F633137666F3E1F09B0C9793322D8`），`dist\秘境星仪\` 30 个文件共 2,424,507 字节（2.31 MB）。v2.1.0 安装包不再随仓库 `release/` 提供，GitHub Releases 的 v2.1.0 tag 仍保留其资产。
>
> **v2.0.0 历史交付物（v2.0.0 历史）**：`release/秘境星仪-2.0.0-x64.msi`（1,490,944 字节）；`release/秘境星仪-2.0.0-x64-安装.exe`（1,644,032 字节，ProductCode `{D8A282C6-F66F-4BB3-B5D1-7AE97265B017}`），已由 2.1.1 取代。
>
> 本文件是本次重构的协作契约与历史记录，保留并在 README 中引用。文中提到的 `electron/*.js`、`scripts/afterPack.js` 均为重构前的旧版文件，已随 v2.0.0 移除，仅作对照说明；现行实现见 `native/`、`installer/`、`scripts/build-*.ps1`。
>
> 注：下文「目标」一节对常驻内存的预估偏乐观——实测高负载 WebGL 页面下，系统 WebView2 运行时子进程内存与旧版内置 Chromium 接近（宿主自身 WorkingSet 约 47.3 MiB）；完整实测数据见 README「性能实测」小节与 `release\perf-native.txt`。页面渲染循环已按 ≥15.5 ms 间隔节流（约 60 fps 封顶，实测实际渲染约 54.9 fps），并暴露 `window.__mjRendered` 供性能采样统计实际渲染帧。

## 目标

用「极小的 C# 原生宿主 + 系统 WebView2 运行时」替换 Electron：

- 安装包体积：112 MB → 约 1.5–2.5 MB。
- 常驻内存：Electron 数百 MB → WebView2 共享运行时约 100–150 MB，宿主 exe < 20 MB。
- 功能与体验完全一致：全屏桌面壁纸层挂载（图标之下）、右下角交互控制台自动淡隐/悬停浮现、鼠标拖拽旋转、滚轮缩放、托盘（开机自启 / 重新加载 / 退出）、单实例。
- 版本号：**2.0.0**（v2.0.0 历史；当前版本为 2.1.1，见文末「v2.1.1 更新记录」）；MSI 沿用 UpgradeCode `3f6b1c9a-72d4-4e8b-9a15-6c2d5e8f4b70`，实现从 Electron 1.x 的 MajorUpgrade 自动升级卸载。

## 工具链（本机已验证）

- 编译器：`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（.NET Framework 4.8，**C# 5 语法**：支持 async/await、lambda、LINQ；**不支持** 字符串插值 `$""`、`?.`、`nameof`、表达式体成员、`out var`、元组、`using static`、局部函数、模式匹配等）。
  - C# 5 可用：`string.Format`、`var`、`async/await`、`Task`、`dynamic`、可选参数、自动属性。
- WebView2 SDK 包：`Microsoft.Web.WebView2` **1.0.4443.33**（NuGet）。已解压于 `D:\mijing-work\.tmp-wv2\pkg`，构建脚本应能自动下载到 `.cache/webview2/`：
  - URL：`https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4443.33/microsoft.web.webview2.1.0.4443.33.nupkg`
  - 需要文件：
    - `lib\net462\Microsoft.Web.WebView2.Core.dll`（696 KB）
    - `lib\net462\Microsoft.Web.WebView2.WinForms.dll`（38 KB）
    - `runtimes\win-x64\native\WebView2Loader.dll`（191 KB）
- 本机 WebView2 Runtime 已安装（159.x）；Win10/11 绝大多数机器自带，缺失时宿主给出提示并引导下载。
- WiX 3.14.1：`D:\mijing-work\.cache\wix314\bin\`（含 candle.exe / light.exe / WixUIExtension.dll / WixUtilExtension.dll）。官方 binaries zip 不含 `.wxl`，需从 WiX 源码仓库下载 `WixUI_zh-CN.wxl`、`WixUI_en-us.wxl` 并随仓库提交到 `installer/wix/`（源地址 `https://raw.githubusercontent.com/wixtoolset/wix3/wix3141rtm/src/ext/UIExtension/wixlib/<name>`）。

## 目录与产物契约

```
assets/icon.ico            应用图标（黑金浑天仪，已有）
app/                       原 Gemini Canvas 产物（不改动）
native/                    C# 宿主源码（*.cs）、app.manifest、web/preload.js
dist/秘境星仪/              构建产物（git 忽略）
  秘境星仪.exe
  Microsoft.Web.WebView2.Core.dll
  Microsoft.Web.WebView2.WinForms.dll
  WebView2Loader.dll
  app/                     app/ 的完整副本
scripts/build-native.ps1   编译宿主 + 暂存 dist
scripts/build-msi.ps1      调用 build-native.ps1 + heat/candle/light 生成 MSI
scripts/build-setup.ps1    编译 installer/Setup 为 EXE 安装引导程序（内嵌 MSI）
scripts/verify-setup.js    核验 EXE 安装引导程序（内嵌 MSI 一致性、参数、图标、版本信息、残留）
installer/Product.wxs      WiX 源
installer/wix/*.wxl        中英文本地化
installer/Setup/Program.cs EXE 安装引导程序源码（WinExe，C# 5）
installer/Setup/setup.manifest  引导程序清单（asInvoker、DPI 感知）
installer/license.rtf      （可选）许可文本
release/秘境星仪-2.0.0-x64.msi   最终 MSI（v2.0.0 历史，git 忽略）
release/秘境星仪-2.0.0-x64-安装.exe  EXE 安装引导程序，内嵌同一份 MSI（v2.0.0 历史，git 忽略）
.cache/                    构建缓存（git 忽略）
```

构建顺序：`build-native.ps1` → `build-msi.ps1` → `build-setup.ps1`（`build-setup.ps1` 用系统 `csc.exe` 以 `/win32icon:assets\icon.ico` 编译，并把 MSI 以资源 `MijingXingyiSetup.EmbeddedMsi` 内嵌）。

旧 `electron/` 目录与 `scripts/afterPack.js` 已在重构完成后删除（图标已复制到 `assets/icon.ico`）。

## 运行时行为规格

### 1. 进程与单实例

- `[STAThread] Main`：`SetProcessDPIAware()`（或通过 manifest `dpiAware=true`，系统级 DPI 感知），`Application.EnableVisualStyles()`。
- 单实例：命名 Mutex（如 `Local\MijingXingyi_SingleInstance`）。第二个实例通过命名 EventWaitHandle 通知第一个实例弹出托盘气泡「秘境星仪已在运行」，然后退出。
- 未捕获异常写入日志文件，不弹崩溃框。

### 2. WebView2 初始化

- 用户数据目录：`%LOCALAPPDATA%\MijingXingyi\WebView2`（路径为纯 ASCII）。
- `CoreWebView2Environment.CreateAsync(null, userDataDir, options)`，`AdditionalBrowserArguments` 合并：
  - 固定参数：`--disable-features=CalculateNativeWinOcclusion --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`
  - 追加环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 的值（**必须**，冒烟测试会用它注入 `--remote-debugging-port=9333`；若显式参数覆盖了环境变量则 CDP 无法开启）。
- 若 `CoreWebView2Environment.GetAvailableBrowserVersionString()` 抛出 `WebView2RuntimeNotFoundException` 或返回空：弹出 MessageBox 说明需要 WebView2 运行时，询问是否打开下载页（`https://go.microsoft.com/fwlink/p/?LinkId=2124703`），然后退出。
- `EnsureCoreWebView2Async` 后设置：
  - `Settings.AreDefaultContextMenusEnabled = false`
  - `Settings.IsStatusBarEnabled = false`
  - `Settings.IsZoomControlEnabled = false`
  - `Settings.AreBrowserAcceleratorKeysEnabled = false`（若该属性在 1.0.4443.33 中不存在则跳过）
  - `Settings.AreDevToolsEnabled`：输入转发依赖 `CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent")`；先尝试设为 `false` 并验证 CDP 调用是否可用，如不可用则设为 `true`（并在注释中说明原因）。
  - 自动拒绝权限请求（`PermissionRequested` → `e.State = CoreWebView2PermissionState.Deny`）。
  - `DefaultBackgroundColor = Color.FromArgb(255, 5, 5, 8)`（避免白闪；注意该属性类型为 `System.Drawing.Color`）。
- 资源映射：`SetVirtualHostNameToFolderMapping("app.local", appDir, CoreWebView2HostResourceAccessKind.Allow)`，导航到 `https://app.local/index.html`。
- 导航安全：`NavigationStarting` / `NewWindowRequested`：只允许 `https://app.local/` 前缀，其余取消；`NavigationCompleted` 失败则 1 秒后重试导航/重建。
- 崩溃恢复：`ProcessFailed` → 记录日志并按旧版逻辑延迟重建（约 600ms 节流）；WebView2 初始化失败也重试（指数退避上限 5s）。
- 测试用环境变量：`XG_TEST_HOOK=1` 时打开日志详细输出（可选）；`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 始终透传。

### 3. 预加载脚本（`native/web/preload.js`）

- 源码作为普通 JS 文件随 exe 打包（嵌入资源或从 `native/web/preload.js` 以嵌入资源编译进 exe；建议 csc `/resource:native/web/preload.js,xg.preload.js`）。
- 宿主在 `AddScriptToExecuteOnDocumentCreatedAsync` 中送入：`window.__XG_ENV__ = <JSON>;` + preload 源码，**必须 await 完成后再 Navigate**（或保证在页面脚本前执行）。
- 环境 JSON（物理像素，主屏）：`{ "bounds": {x,y,width,height}, "workArea": {x,y,width,height} }`。
- 移植 `electron/preload.js` 的控制台全部逻辑（CSS、位置计算、状态机 AUTO_HIDE/LEAVE_HIDE/HOLD_SAFETY/HOT_PADDING/EDGE_MARGIN、hitRects/hotRect 计算），**视觉行为必须与旧版一致**：
  - 通信改为 `window.chrome.webview`：
    - 页面 → 宿主：`window.chrome.webview.postMessage(obj)`，对象含 `type`：
      - `{type:"state", visible, collapsed, hitRects:[{x,y,w,h}], hotRect:{x,y,w,h}|null, viewport:{w,h}}`（坐标为 CSS px；状态变化时上报，且每次 resize/scroll/延时结束后及时上报；为稳妥可节流 ~50ms 或在每次状态迁移时上报）。
      - `{type:"log", level, message}`（可选，转发 console 错误便于诊断；不要把正常 console.log 全部刷给宿主）。
    - 宿主 → 页面：`webView.CoreWebView2.PostWebMessageAsJson(...)` 发送：
      - `{type:"hover", inside:true|false}`（对应旧 `xg:hover`）
      - `{type:"shown"}`（对应旧 `xg:shown`）
      - `{type:"env", bounds:{...}, workArea:{...}}`（显示设置变化时更新）
      - 监听方式：`window.chrome.webview.addEventListener("message", function(e){ var m = e.data; ... })`（e.data 为已解析对象）。
  - 注意 `window.chrome.webview` 在文档创建脚本中应已存在；若在极少数情况下不存在，做 `document.addEventListener('DOMContentLoaded')` 兜底或轮询。
  - 语义对照：旧 `xg:shown` 触发后开始自动淡隐计时；`xg:hover` 控制悬停保持显示。按旧 preload 的具体分支 1:1 移植。
- 页面缩放/窗口尺寸变化：resize 时重新计算并上报 state；收到 `env` 消息时更新环境变量并重算。

### 4. 窗口挂载（移植 `electron/wallpaper.js`）

- WinForms `Form`：`FormBorderStyle.None`、`ShowInTaskbar=false`、`StartPosition=Manual`、`AutoScaleMode=None`、`BackColor=Color.FromArgb(5,5,8)`、`Text="秘境星仪"`、Bounds = 主屏物理边界（`Screen.PrimaryScreen.Bounds`，系统 DPI 感知下即物理像素）。子控件 `WebView2`（`Microsoft.Web.WebView2.WinForms.WebView2`）`Dock=Fill`。
- **不设置 `WS_EX_LAYERED`**（页面本身不透明；WinForms 子窗口 + WebView2 在分层父窗口下渲染不可靠）。其余样式与挂载拓扑完整移植：
  - 拓扑判定/挂载/`verify`/`refreshDesktop`/`desktopHitAt` 逻辑参考旧 `wallpaper.js` 的 raised / classic / top-workerw / progman 分支。
  - raised 拓扑：`WS_CHILD | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE`（去掉 `WS_POPUP/WS_CAPTION/WS_THICKFRAME` 等），`SetParent(form, Progman)`，插到 `SHELLDLL_DefView` 之下、子 `WorkerW`（如有）之上。
  - 经典拓扑：挂到顶层 `WorkerW`，z 序参考旧实现。
  - `verify`：每 4 秒自检（父窗口/根类/可见性/窗口矩形覆盖主屏/WebView2 存活/未崩溃），失败则重挂或重建（600ms 节流）。旧 `verify` 中层 alpha=255 的检查删掉。
  - `refreshDesktop`：`InvalidateRect` + `UpdateWindow` 刷新 Progman/DefView。
  - `desktopHitAt`：`WindowFromPoint` + `GetAncestor(GA_ROOT)` 根类名 `Progman`/`WorkerW` 判定鼠标是否在桌面（用于输入转发过滤）。
- 窗口显示顺序：先创建 Form（不 Show）→ 初始化 WebView2 → 挂载后再显示（`ShowWindow(handle, SW_SHOWNOACTIVATE)` 或 `form.Visible=true`），避免弹出前台窗口。
- 显示设置变化（`Microsoft.Win32.SystemEvents.DisplaySettingsChanged`）：更新 Form Bounds、重新挂载/verify、向页面发送新的 `env` 消息（或重载页面）。`SessionSwitch`（锁屏）时暂停输入轮询与渲染（如 `webView.Visible=false` 或 `CoreWebView2Controller.IsVisible=false`），解锁恢复并 verify。
- 需要时处理 `WM_DISPLAYCHANGE`/`WM_DPICHANGED` 的合理兜底。

### 5. 输入转发（移植 `electron/input.js`，改用 CDP）

- 60 Hz 轮询（WinForms Timer Interval≈16ms，UI 线程）读取：
  - 光标位置 `GetCursorPos`（物理像素）；按键 `GetAsyncKeyState(VK_LBUTTON)`；`WindowFromPoint`+`GetAncestor` 判定是否在桌面。
  - 页面 `state` 提供 CSS 坐标的 `hitRects`、`hotRect`、`viewport`。
  - 物理→CSS 比例：`scale = 窗口物理宽 / state.viewport.w`（等价 DPR，不依赖系统 DPI API）。鼠标 CSS 坐标 = `(cursorPhys - bounds.origin) / scale`。
- 状态机与过滤规则 1:1 移植 `electron/input.js`：`DRAG_THRESHOLD_PX=3`、`WHEEL_DELTA_PER_NOTCH=120`、`idle/pending/drag/panel`；panel 命中（hitRects）、hotRect 悬停（48px padding/16px edge margin 的同款逻辑由 preload 的 state 提供；宿主只需判断 `inside`）；滚轮过滤（拖拽中、非桌面、面板上的滚轮忽略）。
- 事件注入统一使用：
  `core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", json)`（fire-and-forget，`ContinueWith` 观察异常防 UnobservedTaskException；如 CDP 调用返回错误，记录一次日志并降级/报错）。
  - 按下/移动/抬起：`type` = `mousePressed` / `mouseMoved` / `mouseReleased`；参数含 `x`、`y`（CSS px）、`button:"left"`（按下/抬起）、`buttons`（按下/拖动=1，抬起=0）、`clickCount:1`。无按键悬停移动也按旧逻辑需要时转发（如面板悬停交互），具体转发条件对照旧 input.js。
  - 滚轮：`type:"mouseWheel"`、`deltaX:0`、`deltaY:<旧逻辑等价后的 DOM 方向值>`、`x`,`y`。**注意符号**：CDP `mouseWheel.deltaY` 与 DOM `WheelEvent.deltaY` 同号（负=向上=OrbitControls 拉近），而旧 Electron 代码里 `sendInputEvent` 与 DOM 符号相反。旧代码 `rotation`（负=滚轮上）→ 旧转发 `-round(rotation*120)` → 页面符号再取反 → 页面 `deltaY = round(rotation*120)`。因此 CDP 应直接发 `deltaY = Math.round(rotation * 120)`（向上滚为负值、拉近）。**必须实际验证**（可通过 CDP 触发滚轮前后读取相机距离确认）。
  - 如果 `AreDevToolsEnabled=false` 导致 `CallDevToolsProtocolMethodAsync` 被拒，则将 `AreDevToolsEnabled=true`。
- 全局滚轮：用 `SetWindowsHookEx(WH_MOUSE_LL)`（独立线程 + 消息循环，回调委托保活），`WM_MOUSEWHEEL` 读取 `MSLLHOOKSTRUCT.mouseData` 高 16 位有符号值（`HIWORD`），累计到线程安全队列，在轮询 tick 中消费（1 格 = 120）。替代 uiohook。
- 悬停：轮询 tick 计算 `inside = hotRect 含光标`（或旧逻辑规则），变化时向页面 post `{type:"hover", inside}`。
- 初始化完成后向页面 post `{type:"shown"}`（对照旧 main 的触发时机）。
- Logitech/触摸板细小滚动、快速滚动的累计与取整规则参考旧 `handleWheel`。
- 可选性能优化（低风险才做）：前台为全屏应用（非桌面、非本进程）时暂停 WebView 渲染，退出全屏恢复；锁屏/休眠期间同样暂停。若实现有渲染恢复风险可不做，但需在回复中说明。

### 6. 托盘与自启

- `NotifyIcon`（图标用内嵌 `assets/icon.ico`，Tooltip「秘境星仪」），菜单：`开机自启`（勾选状态实时读取注册表）、`重新加载`（重载页面 / 重建 WebView）、`退出`（清理托盘、销毁 WebView、退出进程）。
- 开机自启：`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名「秘境星仪」，值 `"<exe完整路径>"`。行为对齐旧 `electron/main.js`（首次运行是否默认写入自启、托盘勾选读写规则以旧版为准）。
- 第二个实例触发时弹出托盘气泡「秘境星仪已在运行」。
- 日志：`%LOCALAPPDATA%\MijingXingyi\host.log`（>256KB 时截断重写），记录启动、WebView2 版本、挂载拓扑、重建原因、输入/CDP 异常、退出。

### 7. 构建脚本

`scripts/build-native.ps1`（PowerShell 7，UTF-8 with BOM 或纯 ASCII，含中文需保存 UTF-8 BOM 以兼容 Windows PowerShell 5 亦可运行）：

- `$ErrorActionPreference='Stop'`；`Set-Location` 仓库根。
- 准备 WebView2 SDK：若 `.cache/webview2/pkg/lib/net462/Microsoft.Web.WebView2.Core.dll` 不存在则下载 nupkg 并 `Expand-Archive`（注意 nupkg 是 zip）。
- 准备 `dist\秘境星仪\`：复制 3 个 SDK DLL 到根、复制 `app\` 到 `dist\秘境星仪\app\`（清空重建）。
- 编译（csc）：
  ```
  /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /utf8output
  /win32icon:assets\icon.ico /win32manifest:native\app.manifest
  /resource:assets\icon.ico,mijing.icon.ico
  /resource:native\web\preload.js,xg.preload.js
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll
  /r:<WebView2.Core.dll> /r:<WebView2.WinForms.dll>
  /out:dist\秘境星仪\秘境星仪.exe native\*.cs
  ```
  - 注意 manifest 与 icon 路径。
- 输出各文件大小与合计。

### 8. MSI（由打包 agent 负责，见下）

- ProductName「秘境星仪」、Manufacturer「秘境星仪」、Version 2.0.0（v2.0.0 历史）、UpgradeCode `3f6b1c9a-72d4-4e8b-9a15-6c2d5e8f4b70`、新 ProductCode GUID（v2.0.0 历史：`{D8A282C6-F66F-4BB3-B5D1-7AE97265B017}`）、`InstallScope="perUser"`、`Platform="x64"`、Language 2052 / Codepage 936。
- 安装目录：`[LocalAppDataFolder]Programs\秘境星仪`。
- 文件：`dist\秘境星仪\**`（heat 收集）；桌面快捷方式与开始菜单快捷方式「秘境星仪」指向 `秘境星仪.exe`，图标 `assets\icon.ico`，WorkingDirectory=INSTALLDIR。
- UI：WiX `WixUI_InstallDir` 或 `WixUI_Minimal`，zh-CN 本地化；ARP 图标/信息；可选完成页「立即启动」复选框。
- 产物：`release\秘境星仪-2.0.0-x64.msi`（v2.0.0 历史）；`light -dcl:high` 高压缩。
- 测试不得破坏本机已有安装（仅用 `msiexec /a` 行政安装解包验证，或确认无已安装产品才做静默安装/卸载）。

### 9. 冒烟测试（由 testing agent 负责）

- 改造 `scripts/smoke.js`（Node，内置 WebSocket/ws 依赖沿用现有实现；先读旧脚本）：
  - 启动 `dist\秘境星仪\秘境星仪.exe`，环境变量加入 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`（如宿主透传生效）。
  - CDP 目标 URL 过滤改为 `https://app.local/`。
  - 校验：canvas 存在且尺寸>0、控制台存在、WebGL 版本、无 JS 异常、截图输出 `release/smoke-preview-native.png`。
  - 输出 `SMOKE_OK` / `SMOKE_FAILED`；结束时只结束本次启动的进程树。
- 可选补充：通过 CDP 在页面内检查拖拽/滚轮后相机变化（直接调用 `Input.dispatchMouseEvent` 或通过宿主转发验证），性能采样（进程工作集、启动耗时），写入 `release/perf-native.txt`。

## v2.1.0 更新记录（历史，v2.0.0 之后）

> 本节为 **v2.1.0 历史更新记录**，保留原文不变；v2.1.0 的 MSI 与 Setup 已由 v2.1.1 的对应文件取代，当前版本信息、ProductCode 与产物以文末「v2.1.1 更新记录」为准。
>
> 本节记录 v2.1.0 相对上文 v2.0.0 规格的新增与变更。上文正文保留为 v2.0.0 历史；凡与本节冲突之处（产物名、ProductCode、安装引导界面、退出流程等），以本节及文末「v2.1.1 更新记录」为准。

### 1. 版本与产物

| 项目 | v2.1.0 |
| --- | --- |
| 版本号 | 2.1.0：`package.json` `version`、`native/Program.cs` `APP_VERSION`、`native/app.manifest` 2.1.0.0、`installer/Setup/Program.cs` 程序集/文件版本 2.1.0.0、`installer/Setup/setup.manifest` 2.1.0.0、`installer/Product.wxs` `Version="2.1.0"`、`build-msi.ps1` / `build-setup.ps1` `$productVersion = '2.1.0'` |
| ProductCode | `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`（v2.0.0 为 `{D8A282C6-F66F-4BB3-B5D1-7AE97265B017}`，已作废） |
| UpgradeCode | `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`（不变） |
| 升级策略 | `MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`，可从 v1.x / v2.0.0 自动升级；安装前自动关闭运行中的「秘境星仪.exe」 |
| MSI | `release\秘境星仪-2.1.0-x64.msi`，1,503,232 字节（约 1.43 MB），SHA256 `FEC8CBFD9132C728BB3900239F2FBDF4874E677F351C3A245E4F942C23040AD2` |
| EXE 引导程序 | `release\秘境星仪-2.1.0-x64-安装.exe`，1,680,384 字节（约 1.60 MB），SHA256 `9213D74A3A02AC00968A1511D598A20E855F633137666F3E1F09B0C9793322D8`，内嵌同一份 MSI |
| dist | `dist\秘境星仪\` 共 30 个文件、2,424,507 字节（约 2.31 MB）；`秘境星仪.exe` 392,704 字节 |

### 2. 新增与变更文件

- `app/fx.css`（6,714 字节）：启动加载排版（`#loader`、`.loader-title`、`.loader-sub`）、特效画布 `#mj-fx-canvas`（`z-index: 35`、`pointer-events: none`）、引导卡片 `#mj-onboard`（`z-index: 48`）、`?` 按钮 `#btn-guide` 与四套主题色变量；`:root` 新增 `--mj-cursor` / `--mj-cursor-pointer`（黑曜鎏金默认 32×32 星盘 SVG data-URI，热点 16 16），`html.mj-custom-cursor` 下隐藏系统指针并切换为星盘光标（交互控件用指针态、文本输入保留 `cursor: text`）；`html.mj-cursor-idle` 下基础区域改用 CSS 静态主题星盘 `var(--mj-cursor)`（交互控件仍为 `var(--mj-cursor-pointer)`），`#loader`（`z-index: 50`，高于画布 35）不在 `cursor: none` 列表内、始终显示 `var(--mj-cursor)`；`body.mj-exiting #canvas-container` 额外 `pointer-events: none`，`body.mj-exiting` 兜底 `cursor: auto !important` 时显式列出各 ID、交互控件与滑块 thumb 伪元素以保证特异性。
- `app/fx.js`（41,003 字节）：运行时鼠标 / 点击特效、主题星盘光标、碎屏退出动画、首次使用引导卡片、加载遮罩收起与浏览器预览快捷键；对外暴露 `window.__MJ_FX__`（`onCursor(x, y, inside, interactive)`、`onClick`、`setTheme`、`triggerExitShatter`、`showOnboarding`）；`buildCursorSVG(palette, isPointer)` 按主题生成星盘 SVG，`applyThemePalette` 实时写入两个光标 CSS 变量；内部含 `enableCustomCursor` / `disableCustomCursor` / `enableIdleCursor` / `restoreDynamicCursorIfReady` / `releaseCustomCursor` / `isPointerOutsideOrUnfocused`，负责独立浏览器模式下的 idle 交还与唤醒、视口外出窗释放，以及宿主交互命中区内跳过空闲淡出。
- `app/index.html`（59,742 字节）：引入 `fx.css` / `fx.js`；加入加载排版 `#loader`（标题「秘境星仪」、副标题「正在唤醒神圣几何法阵...」）、`#mj-fx-canvas` 挂载点、`#mj-onboard` 容器与控制台 `?` 按钮 `#btn-guide`。
- `native/HostContext.cs`：退出流程改为两阶段碎屏握手（`QuitApp` / `FinishQuit`、`exitShatterPending`、`exitFallbackTimer` 3000 ms、`Exiting` 谓词），并统一在各异步回调与定时器中以 `Exiting` 短路。
- `native/InputForwarder.cs`：向页面投递 `cursor`（含 `interactive`）与 `clickEffect` 消息（见第 3 节）；确认宿主窗口为桌面壁纸常驻层（`WS_CHILD + WS_EX_TOOLWINDOW + WS_EX_NOACTIVATE` 挂到 `Progman`/`WorkerW`，位于桌面图标层之下，不激活不抢焦点、不接收真实鼠标事件），代码中无 `ShowCursor` / `SetSystemCursor` / `SetCursor` / `WM_SETCURSOR` / `LoadCursor`，系统指针从未被全局隐藏。
- `native/web/preload.js`：转发宿主 `cursor` / `clickEffect` / `exitShatter` 消息给 `window.__MJ_FX__`（`cursor` 转发为 `onCursor(m.x, m.y, !!m.inside, !!m.interactive)`，向后兼容旧 3 参数调用，`interactive` 缺省 `false`）；`hitRects` 纳入可见的引导卡片；监听 `#mj-onboard` 的 `class` 变化与 `transitionend` 重算 state；收到 `exitShatter` 而页面无特效模块时立即回 `exitShatterDone`。
- `native/Program.cs`、`native/app.manifest`：版本升至 2.1.0 / 2.1.0.0。
- `installer/Setup/Program.cs`、`installer/Setup/setup.manifest`：自绘安装向导 UI（见第 5 节）；版本 2.1.0.0，`asInvoker`，不声明 `dpiAware`。
- `installer/Product.wxs`：Version 2.1.0、新 ProductCode。
- `scripts/build-native.ps1`、`scripts/build-msi.ps1`、`scripts/build-setup.ps1`：版本号更新；`build-setup.ps1` 增加 `System.Drawing.dll` 引用（自绘界面需要）。
- `scripts/verify-setup.js`：核验项扩充至 27 项（版本号从 `package.json` 读取；覆盖内嵌 MSI 与 release MSI 字节级一致、PE GUI 子系统、WinForms / Drawing 引用、清单 `asInvoker` 且无 `dpiAware`、`build-setup.ps1` 引用、`--help` 文案等），通过输出 `SETUP_VERIFY_OK`。
- `scripts/smoke.js`：必需检查 21 项，新增 `fxApiOk`、`fxCanvasOk`、`fxCanvasCountOk`，以及本次更新加入的 `fxCursorThemeOk` 与 `fxCursorHostNoHideOk`：前者采用自适应主题探测——读取初始 `--mj-cursor` / `--mj-cursor-pointer` 并解码颜色识别初始主题 key，动态选择与初始不同的目标主题（如初始黑曜鎏金切到苍穹秘银、初始苍穹秘银切到秘境翡翠）切换并校验两变量色值变化，再恢复初始主题并严格比较恢复后的两个变量与初始值逐字节一致（`restoredMatchesInitial`），不再硬编码具体主题，主流程兜底同样恢复初始主题；后者在宿主模式调用 `onCursor(x, y, true, true)` 前后及复位后均无 `mj-custom-cursor` 类、`html` / `body` 计算 `cursor` 不为 `none`。两项探测位于截图之后，额外耗时约 0.5–0.7 s；通过输出 `SMOKE_OK`。
- `scripts/perf.js`：保持不变（约 60 s，输出 `PERF_OK` 并写入 `release/perf-native.txt`）。

### 3. 宿主 ↔ 页面消息协议（v2.1.0 新增）

宿主 → 页面（`PostWebMessageAsJson` / `PostFxMessage`，preload 转发）：

- `{"type":"cursor","x":<CSS px>,"y":<CSS px>,"inside":true|false,"interactive":true|false}`：仅当「是否位于桌面层」或 `interactive` 变化，或位于桌面层且坐标相对上次发送变化 ≥ 2 CSS px 时发送。`inside` 为 true 的条件：光标在主屏内且 `WallpaperHost.DesktopHitAt`（`WindowFromPoint` + `GetAncestor(GA_ROOT)` 根类为 `Progman` / `WorkerW`）判定为桌面层；`interactive` 为 true 的条件：光标位于桌面层且位于 `panel.HitRects` 内（控制台面板 / `#btn-toggle-ui` / 引导卡片），供页面在交互命中区叠加 30 px 主题星盘位图（纯视觉，系统箭头保持可见）；宿主交互命中区（`window.__XG_ENV__ && cursor.interactive`）内跳过 3.6 s 空闲淡出并刷新计时（保持 `targetAlpha = 1`），离开命中区后恢复空闲淡出与 rAF 休眠。preload 调 `window.__MJ_FX__.onCursor(x, y, !!inside, !!interactive)`（兼容旧 3 参数调用，`interactive` 缺省 `false`）。
- `{"type":"clickEffect","x":<CSS px>,"y":<CSS px>}`：桌面层左键按下边沿时发送，位于面板 `hitRects` 判定之前——即每次落在桌面层的左键按下都会触发波纹 / 星火 / 晶屑，随后才按 `hitRects` 决定是否以 Panel 模式转发给页面按钮。preload 调 `window.__MJ_FX__.onClick(x, y)`。
- `{"type":"exitShatter"}`：托盘「退出」且满足碎屏播放条件时发送（见下）。

页面 → 宿主（`window.chrome.webview.postMessage`）：

- `{"type":"exitShatterDone"}`：页面碎屏动画播放结束（`T_TOTAL = 1.66 s`）后由 `fx.js` 发送。宿主仅在 `exitShatterPending` 为真时接受并转入 `FinishQuit()`；非 pending 状态收到的迟到消息记日志后忽略。

退出握手流程：

1. `QuitApp()`：若页面已挂载、未锁屏且 `CoreWebView2` 存活（`canShatter`），置 `exitShatterPending = true`，立即停止输入轮询与滚轮钩子，停止 `inputTimer` / `verifyTimer` / `rebuildTimer` / `attachTimer` / `initRetryTimer` / `startupTimer`，隐藏托盘图标；先创建 3000 ms 的 `exitFallbackTimer`（须大于动画 `T_TOTAL = 1.66 s` 并留余量），再发送 `exitShatter`；投递失败则直接 `FinishQuit()`。
2. 收到 `exitShatterDone`（且 pending）或 3000 ms 兜底超时 → `FinishQuit()`：置 `isQuitting`、停掉兜底定时器、执行 `Cleanup()` 后退出消息循环。
3. 不满足 `canShatter`（页面不可用、未挂载、锁屏、核心未就绪）时直接 `FinishQuit()`，不等待动画。
4. `Exiting` 谓词：`isQuitting || exitShatterPending`。为真期间禁止重建窗口、重挂载、初始化重试、输入转发、显示设置刷新、托盘重建、发送 `hover` / `shown` 等（`HostContext.cs` 中所有相关入口均以 `Exiting` 短路）。
5. 浏览器预览触发的碎屏（`triggerExitShatter({isHostExit:false})`）不回发 `exitShatterDone`；若预览进行中收到宿主 `exitShatter`，会升级为宿主退出并在动画结束时回发。

preload 的 `hitRects` 变更：

- 新增 `computeGuideRects()`：当 `#mj-onboard` 带有 `mj-onboard-visible` 类且宽高 > 0 时，以 `getBoundingClientRect()` 四舍五入生成矩形；即使控制台隐藏，引导卡片矩形仍独立上报（控制台 DOM 缺失时也只上报引导卡片）。
- 通过 `MutationObserver`（监听 `#mj-onboard` 的 `class` 属性）与 `transitionend` 在引导卡片显示 / 隐藏后重算并上报 `state`。
- 命中面板、`?` 按钮或可见引导卡片时，宿主进入 Panel 模式并经 CDP 转发鼠标事件；其余桌面层区域仍按原拖拽阈值 / 单击忽略逻辑处理。

### 4. 页面行为（`app/`）

- 启动加载：`#loader` 全屏加载排版（「秘境星仪 / 正在唤醒神圣几何法阵...」）；宿主预热 WebView2 并等待就绪，页面完成后收起加载层。
- 运行时特效（`fx.js`，覆盖画布 `#mj-fx-canvas`，`pointer-events: none`）：鼠标拖尾（`maxAge` 0.34 s 渐隐）、微准星、点击涟漪 / 星火 / 晶屑、控制台按钮高亮与 `?` 按钮提示；四套主题色。30 fps 节流（`RUNTIME_FRAME_MS = 31`），画布 DPR 上限 `FX_DPR_MAX = 1.5`；光标空闲约 3.6 s（`lastMoveAt > 3600`）后准星与拖尾渐隐，所有效果收敛后停止 `requestAnimationFrame` 休眠，有新输入再唤醒。浏览器预览时直接监听 `pointermove` / `pointerdown`。
- 主题星盘光标：`buildCursorSVG(palette, isPointer)` 按主题 accent / secondary 生成 32×32 星盘 SVG（普通态与可点击态，热点 16 16），`applyThemePalette` 实时写入 `--mj-cursor` / `--mj-cursor-pointer`。仅独立浏览器模式（`!window.__XG_ENV__`）：`enableCustomCursor()` 检测到 `body.mj-exiting` 时直接返回，否则在 `pointermove` / `pointerdown` 时添加 `html.mj-custom-cursor`，隐藏系统指针并替换为星盘光标（按钮 / 链接 / 滑块 / 主题按钮 / `#btn-guide` / `#btn-toggle-ui` / 引导卡片控件为星盘指针态，文本输入保留 `cursor: text`）。空闲交还：指针静止约 3.6 s 且画布星环即将淡出、rAF 休眠前，`enableIdleCursor()` 给 `html` 添加 `mj-cursor-idle`，基础区域改由 CSS 静态主题星盘 `var(--mj-cursor)` 接管（交互控件仍用 `var(--mj-cursor-pointer)`），静止时指针不消失；再次移动 / 按下时 `onCursorInput` 先将画布星环 alpha 抬至 ≥0.85 并置 `targetAlpha = 1`，待星环重新可见后由下一帧 `restoreDynamicCursorIfReady()`（条件：不再有 `mj-custom-cursor`，或 `inside && targetAlpha > 0 && alpha >= 0.6`）移除 `mj-cursor-idle`，与 CSS 星盘短暂交叠、不出现无指针空窗。`#loader`（`z-index: 50`，高于画布 35）不在 `cursor: none` 列表内，始终显示 `var(--mj-cursor)`，加载层淡出后由画布星环接管。退出与释放：`body.mj-exiting` 下 `body.mj-exiting #canvas-container` 额外 `pointer-events: none`，兜底 CSS 显式覆盖各 ID、交互控件与滑块 thumb 伪元素并恢复 `cursor: auto !important`；`releaseCustomCursor()`（内部调用 `disableCustomCursor()`）移除 `mj-custom-cursor` 与 `mj-cursor-idle`、清空 pressed / inside / interactive、淡出画布准星并唤醒循环，触发时机包括 `pointerleave` / `mouseleave` / `documentElement mouseleave` / `visibilitychange(hidden)` / `pagehide` / `beforeunload` / 窗口 `blur` / 碎屏退出，以及独立模式 `pointerup` / `pointercancel` 时由 `isPointerOutsideOrUnfocused(e)` 判定指针在视口外或 `!document.hasFocus()`。宿主模式绝不添加 `mj-custom-cursor` / `mj-cursor-idle`、绝不使用 `cursor: none`，仅在 `cursor` 消息 `interactive: true` 时于 `#mj-fx-canvas` 交互命中区叠加 30 px 主题星盘位图（纯视觉，系统箭头保持可见）；宿主 `interactive` 期间跳过 3.6 s 空闲淡出（刷新 `lastMoveAt`、保持 `targetAlpha = 1`），星盘叠加常驻，离开命中区后恢复原空闲淡出与 rAF 休眠；`spawnClickEffect` 刷新 `cursor.lastMoveAt` 并在非退出态且 `cursor.inside` 时恢复 `targetAlpha = 1`，原地点击也能唤回星盘；宿主其他区域休眠逻辑不变。
- 首次引导卡片 `#mj-onboard`：三步（旋转 / 缩放、控制台、托盘与退出）；启动后延迟 1.1 s 显示；支持「上一步 / 下一步 / 跳过」「开始探索」、点击遮罩与 `Esc` 关闭；已读记录在 `localStorage` 键 `mj_onboard_done_v2`；控制台 `?` 按钮 `#btn-guide` 点击后从第 1 步重播。
- 碎屏退出动画：`T_TOTAL = 1.66 s`（碎片坠落淡出结束）；仅 `isHostExit` 时在结束回调中向宿主发送 `exitShatterDone`。
- 浏览器预览：仅在独立浏览器（无 `window.__XG_ENV__`）下启用直接鼠标监听与 `Ctrl+Shift+E` 碎屏预览快捷键；在宿主 WebView2 中由宿主消息驱动。

### 5. 安装引导程序自定义向导（`installer/Setup/Program.cs`）

- 窗口：`ClientSize = 760×476`，自绘黑金星轨风格，3 步步骤条：「1 环境准备」（系统环境检查）→「2 安装选项」→「3 部署完成」（进度与上手指引）。
- 安装选项（默认均开启）：
  - 「安装完成后立即启动 秘境星仪」（`optLaunch = true`）；需重启（3010 / 1641）或安装失败时不自动启动。
  - 「快速静默安装（使用当前引导界面进度条）」（`optQuickSilent = true`）：以 `msiexec /i <内嵌 MSI> /qn /norestart` 安装，由引导程序自绘进度条展示（等待 msiexec 期间缓慢逼近 90%，进程退出后跳到 94%，完成页 100%）；未勾选时改用 `/passive /norestart`（仅显示 msiexec 官方进度条，不弹交互向导，避免双界面）。
- 安装进行中拦截用户关闭（标题栏 / Alt+F4 / 任务栏关闭，`CloseReason.UserClosing`），避免进程退出强杀安装子进程导致 msiexec 与临时目录残留。
- 退出码：0 成功；3010 / 1641 表示成功但需要重启（提示重启，不自动启动应用，退出码保留）；1602 仅非静默 `/passive` 时视为用户取消；其他非 0 为失败并展示真实 msiexec 返回码（无返回码时为 1）。
- CLI 模式保持兼容：`/quiet`（或 `/qn`、`/s`）、`/passive`、`/norestart`、`--extract <目录>`、`--sha256`、`--help`；透传 msiexec 退出码（0 / 3010 / 1641 / 1602 等），未知参数报错。
- 清单：`setup.manifest` 为 `asInvoker` 且不声明 `dpiAware`。
- 兼容性说明：桌面 / 开始菜单快捷方式仍由 MSI 自动创建（向导中仅作说明展示），不提供独立勾选项。

### 6. 构建与核验（v2.1.0 实测）

1. `scripts/build-native.ps1` → 输出 `BUILD_OK`（`dist\秘境星仪\` 30 个文件、2,424,507 字节，宿主 exe 392,704 字节）。
2. `scripts/build-msi.ps1` → `release\秘境星仪-2.1.0-x64.msi`（1,503,232 字节）。
3. `scripts/build-setup.ps1` → `release\秘境星仪-2.1.0-x64-安装.exe`（1,680,384 字节）。
4. `node scripts/verify-setup.js` → 27 项检查全部通过，输出 `SETUP_VERIFY_OK`。
5. `node scripts/smoke.js` → 21 项必需检查通过（含 `fxApiOk`、`fxCanvasOk`、`fxCanvasCountOk`、`fxCursorThemeOk`、`fxCursorHostNoHideOk`），输出 `SMOKE_OK`。
6. `node scripts/perf.js` → 约 60 s，输出 `PERF_OK`，结果写入 `release/perf-native.txt`。
7. 静默安装 / 卸载实测：`秘境星仪-2.1.0-x64-安装.exe /quiet /norestart` 退出码 0；`msiexec /x {C7D7BAF1-29F3-469A-975C-A8D99646A5F8} /qn` 退出码 0。
8. 未自动化覆盖：自定义向导 UI 的点击流程仅做过启动冒烟，未做自动点击回归；静默安装与卸载路径已实测。

### 7. 性能实测（2.1.0，同机对比旧版 Electron）

环境：1920×1200 @ DPR 1.25，20 逻辑核，Windows 11 build 26300，WebView2 159.0.0.0，Node v26.12.1，2026-12-28。

| 指标 | v2.1.0 原生 | 旧版 Electron（`release\win-unpacked`） |
| --- | --- | --- |
| 冷启动 spawn→目标 | 平均 865.3 ms（708–1122，n=3） | 788.0 ms |
| 冷启动就绪（ready） | 平均 1639.7 ms（1293–2174，n=3） | 2871.0 ms |
| spawn→下一帧 | 平均 1651.7 ms（1302–2194） | — |
| 空闲宿主 WorkingSet / Private | 47.3 MiB / 27.8 MiB | 149.3 MiB / 115.0 MiB |
| 空闲子进程 WS / Private | 1066.2 MiB / 848.8 MiB（6 个） | 965.2 MiB / 845.8 MiB（3 个） |
| 空闲进程树 WS / Private | 1113.5 MiB / 876.6 MiB（7 进程） | 1114.4 MiB / 960.8 MiB（4 进程） |
| 10 s 窗口末快照（参考） | 进程树 WS 1082.5 MiB | 进程树 WS 1091.8 MiB / Private 935.0 MiB |
| 空闲 CPU（约 10 s 窗口，单核口径） | 46.73%（宿主 0.45% + 子进程 46.28%；10.431 s 窗口，4.875 s CPU） | 172.37%（宿主 3.97% + 子进程 168.40%；10.624 s 窗口，18.313 s CPU） |
| 渲染帧率 | 54.89 fps（165 帧 / 3005.8 ms，rAF 497 次） | 58.16 fps（rAF 回调口径，175 帧 / 3009.1 ms） |

注：`渲染帧率` 为 `window.__mjRendered` 统计的实际渲染帧，rAF 回调次数与之一并记录；旧版 Electron 为未节流 rAF 回调口径。v2.1.0 空闲 CPU 由 v2.0.0 历史基线（空闲单核约 57.6%）进一步降至约 46.7%。内存、CPU、冷启动与帧率均随整机负载波动，以上为 2026-12-28 当次 `release/perf-native.txt` 实测值。

## v2.1.1 更新记录（v2.1.0 之后）

> 本节记录 v2.1.1 相对 v2.1.0 的新增与变更。上文 v2.0.0 规格与「v2.1.0 更新记录（历史）」保留为历史；凡与上文冲突之处（ProductCode、产物名与哈希、cursor 协议、冒烟检查项），以本节为准。

### 1. 版本号（统一为 2.1.1）

| 文件 | 字段 / 值 |
| --- | --- |
| `package.json` | `version` → `2.1.1` |
| `native/Program.cs` | `APP_VERSION` → `"2.1.1"` |
| `native/app.manifest` | `assemblyIdentity version` → `2.1.1.0` |
| `installer/Setup/setup.manifest` | `assemblyIdentity version` → `2.1.1.0` |
| `installer/Setup/Program.cs` | `AssemblyVersion` / `FileVersion` → `2.1.1.0`（Setup exe 的 `FileVersion` / `ProductVersion` 为 `2.1.1.0`，`OriginalFilename` 为 `秘境星仪-2.1.1-x64-安装.exe`） |
| `installer/Product.wxs` | `Version="2.1.1"` |
| `scripts/build-msi.ps1`、`scripts/build-setup.ps1` | `$productVersion = '2.1.1'` |

### 2. 标识与升级

- **ProductCode（新）**：`{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`；**UpgradeCode（沿用）**：`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`，`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`，支持从 Electron 1.x / 2.0.0 / 2.1.0 直接升级，旧版本自动卸载。
- v2.1.0 ProductCode 历史值 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`（仅用于历史卸载命令）。
- 卸载 v2.1.1：`msiexec /x {02DEF438-CB1E-440C-88C0-B8C96EBDB8EA} /qn`。

### 3. 变更摘要

1. **独立浏览器预览模式 —— 主题星盘自定义光标**：`html.mj-custom-cursor` 下基础区域 `cursor: none`，按四套主题以 data-URI SVG 星盘作为指针；交互控件使用 `var(--mj-cursor-pointer)`，文本输入使用 `text`，`#loader` 始终为 CSS 星盘。空闲约 3.6 s 时通过 `html.mj-cursor-idle` 交还 CSS 静态星盘，唤醒时先将星环 alpha 抬升至 ≥0.85 再撤回自定义光标。恢复系统指针的路径覆盖 `pointerleave` / `mouseleave` / `visibilitychange` / `pagehide` / `beforeunload` / `blur`、拖拽出窗松手（`pointerup` / `pointercancel`）以及碎屏退出（`isExiting` 守卫与 `body.mj-exiting` 兜底 `cursor: auto` 与 `pointer-events: none`）。
2. **原生宿主模式 —— 绝不隐藏系统指针**：仅当 `cursor.interactive` 为真（指针位于桌面层且命中 `panel.HitRects` 交互区）时，在 `#mj-fx-canvas` 叠加 30 px 主题星盘并跳过空闲淡出、点击可唤回；native 侧不存在任何系统光标隐藏 API（未使用 `ShowCursor` / `SetSystemCursor` / `SetCursor` / `WM_SETCURSOR` / `LoadCursor`）。
3. **cursor 协议扩展**：`InputForwarder` 的 `cursor` 消息新增 `interactive` 字段；preload 以四参数转发 `onCursor(x, y, inside, interactive)`。
4. **冒烟检查 19 → 21 项**：`scripts/smoke.js` 新增必需检查 `fxCursorThemeOk`（主题切换后光标随主题更新，实测 `initialThemeKey=obsidianGold` → `celestialSilver`，`restoredMatchesInitial=true`）与 `fxCursorHostNoHideOk`（宿主模式不隐藏系统指针，实测 `true`）。
5. **性能基线注记**：`scripts/perf.js` 的基线注记更新为 2.1.1 应为 `dist\秘境星仪\` 30 个文件、2,444,230 字节，宿主 exe 392,704 字节；渲染循环未改动。
6. **文档同步**：`README.md` 与本节同步到 2.1.1（下载表、哈希、ProductCode、升级说明、版本历史）。

### 4. 构建与核验实测（v2.1.1）

1. `scripts/build-native.ps1` → `BUILD_OK`：`dist\秘境星仪\` 30 个文件、2,444,230 字节，宿主 exe 392,704 字节。
2. `scripts/build-msi.ps1` → `release\秘境星仪-2.1.1-x64.msi`（1,511,424 字节）。
3. `scripts/build-setup.ps1` → `release\秘境星仪-2.1.1-x64-安装.exe`（1,688,576 字节，内嵌同一份 MSI）。
4. `node scripts/verify-setup.js` → 27 项检查全部通过，输出 `SETUP_VERIFY_OK`。
5. `node scripts/smoke.js` → 21 项必需检查通过（含 `fxCursorThemeOk`、`fxCursorHostNoHideOk`），输出 `SMOKE_OK`。
6. `node scripts/perf.js` → 输出 `PERF_OK`；渲染循环与特效性能路径未改动，性能与 2.1.0 基本持平，性能数据沿用上文 2.1.0 基准（见「性能实测（2.1.0，同机对比旧版 Electron）」）。

### 5. 产物清单

| 文件 | 大小 | SHA256 |
| --- | --- | --- |
| `release\秘境星仪-2.1.1-x64.msi` | 1,511,424 字节（约 1.44 MB） | `045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA` |
| `release\秘境星仪-2.1.1-x64-安装.exe` | 1,688,576 字节（约 1.61 MB） | `D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9` |
| `dist\秘境星仪\` | 30 个文件，2,444,230 字节（约 2.33 MB） | —（入 MSI 打包） |
| `dist\秘境星仪\秘境星仪.exe` | 392,704 字节 | — |

GitHub Release v2.1.1 资产命名：`MijingXingyi-2.1.1-x64-Setup.exe`、`MijingXingyi-2.1.1-x64.msi`、`SHA256SUMS.txt`。

> **取代关系**：v2.1.1 的 MSI 与 Setup 取代 v2.1.0 的对应文件，v2.1.0 安装包不再随仓库 `release/` 提供；其 Release 资产仍保留在 GitHub Releases 的 v2.1.0 tag 下。v2.1.0 的 ProductCode、产物大小与哈希仅作为历史记录保留在上文「v2.1.0 更新记录（历史）」中。

## 协作与提交

- 主 agent 负责最终集成、审查、提交与推送。
- 各 agent 只改自己负责的目录/文件，避免冲突；交接以本文件与落盘产物为准。
