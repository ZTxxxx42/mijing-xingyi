# 秘境星仪 v2.0.0 原生重构规格（Electron → C# + WebView2）

> **状态：已完成（v2.0.0）**——原生宿主、构建/打包脚本、MSI 安装包与 EXE 安装引导程序均已落地，`release/秘境星仪-2.0.0-x64.msi` 与 `release/秘境星仪-2.0.0-x64-安装.exe` 已产出。
>
> 最终交付物：`release/秘境星仪-2.0.0-x64.msi`（1,490,944 字节）；`release/秘境星仪-2.0.0-x64-安装.exe`（1,644,032 字节，带金色图标的 EXE 安装引导程序，内嵌同一份 MSI，解决 Windows 资源管理器对 `.msi` 固定显示通用图标的问题，支持 `/quiet` `/passive` `/norestart`、`--extract <目录>`、`--sha256`、`--help`）。构建顺序：`scripts/build-native.ps1` → `scripts/build-msi.ps1` → `scripts/build-setup.ps1`，随后可用 `node scripts/verify-setup.js` 核验引导程序（内嵌 MSI 与 release MSI 字节级一致、图标、版本信息、参数边界、无残留）。
>
> 本文件是本次重构的协作契约与历史记录，保留并在 README 中引用。文中提到的 `electron/*.js`、`scripts/afterPack.js` 均为重构前的旧版文件，已随 v2.0.0 移除，仅作对照说明；现行实现见 `native/`、`installer/`、`scripts/build-*.ps1`。
>
> 注：下文「目标」一节对常驻内存的预估偏乐观——实测高负载 WebGL 页面下，系统 WebView2 运行时子进程内存与旧版内置 Chromium 接近（宿主自身 WorkingSet 约 47.4 MiB）；完整实测数据见 README「性能实测」小节与 `release\perf-native.txt`。页面渲染循环已按 ≥15.5 ms 间隔节流（约 60 fps 封顶，实测实际渲染约 54 fps），并暴露 `window.__mjRendered` 供性能采样统计实际渲染帧。

## 目标

用「极小的 C# 原生宿主 + 系统 WebView2 运行时」替换 Electron：

- 安装包体积：112 MB → 约 1.5–2.5 MB。
- 常驻内存：Electron 数百 MB → WebView2 共享运行时约 100–150 MB，宿主 exe < 20 MB。
- 功能与体验完全一致：全屏桌面壁纸层挂载（图标之下）、右下角交互控制台自动淡隐/悬停浮现、鼠标拖拽旋转、滚轮缩放、托盘（开机自启 / 重新加载 / 退出）、单实例。
- 版本号：**2.0.0**；MSI 沿用 UpgradeCode `3f6b1c9a-72d4-4e8b-9a15-6c2d5e8f4b70`，实现从 Electron 1.x 的 MajorUpgrade 自动升级卸载。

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
release/秘境星仪-2.0.0-x64.msi   最终 MSI（git 忽略）
release/秘境星仪-2.0.0-x64-安装.exe  EXE 安装引导程序，内嵌同一份 MSI（git 忽略）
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

- ProductName「秘境星仪」、Manufacturer「秘境星仪」、Version 2.0.0、UpgradeCode `3f6b1c9a-72d4-4e8b-9a15-6c2d5e8f4b70`、新 ProductCode GUID、`InstallScope="perUser"`、`Platform="x64"`、Language 2052 / Codepage 936。
- 安装目录：`[LocalAppDataFolder]Programs\秘境星仪`。
- 文件：`dist\秘境星仪\**`（heat 收集）；桌面快捷方式与开始菜单快捷方式「秘境星仪」指向 `秘境星仪.exe`，图标 `assets\icon.ico`，WorkingDirectory=INSTALLDIR。
- UI：WiX `WixUI_InstallDir` 或 `WixUI_Minimal`，zh-CN 本地化；ARP 图标/信息；可选完成页「立即启动」复选框。
- 产物：`release\秘境星仪-2.0.0-x64.msi`；`light -dcl:high` 高压缩。
- 测试不得破坏本机已有安装（仅用 `msiexec /a` 行政安装解包验证，或确认无已安装产品才做静默安装/卸载）。

### 9. 冒烟测试（由 testing agent 负责）

- 改造 `scripts/smoke.js`（Node，内置 WebSocket/ws 依赖沿用现有实现；先读旧脚本）：
  - 启动 `dist\秘境星仪\秘境星仪.exe`，环境变量加入 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`（如宿主透传生效）。
  - CDP 目标 URL 过滤改为 `https://app.local/`。
  - 校验：canvas 存在且尺寸>0、控制台存在、WebGL 版本、无 JS 异常、截图输出 `release/smoke-preview-native.png`。
  - 输出 `SMOKE_OK` / `SMOKE_FAILED`；结束时只结束本次启动的进程树。
- 可选补充：通过 CDP 在页面内检查拖拽/滚轮后相机变化（直接调用 `Input.dispatchMouseEvent` 或通过宿主转发验证），性能采样（进程工作集、启动耗时），写入 `release/perf-native.txt`。

## 协作与提交

- 主 agent 负责最终集成、审查、提交与推送。
- 各 agent 只改自己负责的目录/文件，避免冲突；交接以本文件与落盘产物为准。
