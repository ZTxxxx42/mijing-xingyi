# 秘境星仪 v2.0.0 原生重构规格（Electron → C# + WebView2）

> **状态：v2.0.0 已完成（历史）、v2.1.0 已交付（历史）、v2.1.1 已交付（历史）、v2.2.0 已交付（历史）；当前已发布版本 v2.3.0（自动更新与更新提示）已交付并发布**——原生宿主、构建/打包脚本、MSI 安装包、自绘向导 EXE 安装引导程序与自动更新器均已落地。v2.0.0、v2.1.0、v2.1.1 与 v2.2.0 的交付物与正文保留为历史；v2.3.0 的变更、构建核验、性能实测与产物清单见文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」。
>
> **v2.3.0 最终交付物**：`release/秘境星仪-2.3.0-x64.msi`（1,576,960 字节，约 1.50 MB，SHA256 `d265c65ad518802424ecd5bb9ca001c06226d0a5446ee0c4bc389cd07a5f3f02`）；`release/秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节，约 1.67 MB，SHA256 `72a9c416117dc5287fb45c6f4e5660f56ed3b411c3a13ff3b5346734b34b1dae`，带金色图标、760×476 自定义安装向导、徽标 `v2.3.0 · x64`，版本信息 2.3.0.0，`OriginalFilename` 为 `秘境星仪-2.3.0-x64-安装.exe`，内嵌同一份 MSI 且 SHA256 与独立 `.msi` 一致，支持 `/quiet` `/passive` `/norestart`、`--extract <目录>`、`--sha256`、`--help`）。`dist\秘境星仪\` 30 个文件共 2,692,589 字节（约 2.57 MiB），宿主 exe 516,096 字节，另含 3 个 WebView2 SDK DLL 共 947,280 字节不变。ProductCode `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`，UpgradeCode 沿用 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`（`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`，支持从 1.x / 2.0.0 / 2.1.0 / 2.1.1 / 2.2.0 直接升级）；卸载 `msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn`。GitHub Release v2.3.0 资产命名：`MijingXingyi-2.3.0-x64-Setup.exe`、`MijingXingyi-2.3.0-x64.msi`、`SHA256SUMS.txt`（小写哈希、两空格分隔、Setup 在前 MSI 在后）；暂存目录 `release\stage-2.3.0\`（含 `notes-v2.3.0.md`）。v2.3.0 取代 v2.2.0：v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面。
>
> **v2.2.0 历史交付物（已由 2.3.0 取代）**：`release/秘境星仪-2.2.0-x64.msi`（1,556,480 字节，约 1.48 MB，SHA256 `A48EE8AA1CB3979C5C4F24DE7CF6FC65DFBB802BAD5FE23BC3FCE9066C6E16FC`）；`release/秘境星仪-2.2.0-x64-安装.exe`（1,733,632 字节，约 1.65 MB，SHA256 `0A2C963D636F0B5901E9FCD4C539E9AF43252456D7C9A723F8B11D073B89C1EB`），`dist\秘境星仪\` 30 个文件共 2,627,130 字节（约 2.5 MiB），宿主 exe 468,992 字节。ProductCode `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`。v2.2.0 的变更、构建核验与性能实测见文末「v2.2.0 更新记录（历史，v2.1.1 之后，「黑曜鎏金」整体打磨）」。
>
> **v2.1.1 历史交付物（已由 2.3.0 取代）**：`release/秘境星仪-2.1.1-x64.msi`（1,511,424 字节，约 1.44 MB / 1.43 MiB，SHA256 `045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA`）；`release/秘境星仪-2.1.1-x64-安装.exe`（1,688,576 字节，约 1.61 MB / 1.60 MiB，SHA256 `D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9`），`dist\秘境星仪\` 30 个文件共 2,444,230 字节（约 2.33 MB），宿主 exe 392,704 字节。ProductCode `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`。v2.1.1 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面。
>
> **构建顺序（v2.1.1，历史）**：`scripts/build-native.ps1` → `scripts/build-msi.ps1` → `scripts/build-setup.ps1` → `node scripts/verify-setup.js`（27 项核验，输出 `SETUP_VERIFY_OK`）；可选 `node scripts/smoke.js`（21 项必需检查，`SMOKE_OK`）与 `node scripts/perf.js`（约 60 s，`PERF_OK`，性能基准沿用 2.1.0）。
>
> **构建顺序（v2.3.0）**：`node scripts/gen-cursors.js --check`（可选 `--check` 校验，输出 `CHECK_OK`；`native/cursors/arrow.cur` / `hand.cur` 已随仓提交）→ `scripts/build-native.ps1`（检查并嵌入两个 `.cur` 资源，`BUILD_OK`）→ `scripts/build-msi.ps1` → `scripts/build-setup.ps1` → `node scripts/verify-setup.js`（27 项核验，输出 `SETUP_VERIFY_OK`）；可选 `node scripts/smoke.js`（42 个检查键、41 项必需，`SMOKE_OK`，注意构建与测试会修改 `dist` 时间戳，先完成打包再跑 smoke）、`node scripts/smoke-update.js`（`UPDATE_SMOKE_OK`，离线 mock 端到端更新测试）与 `node scripts/perf.js`（约 60 s，`PERF_OK`，写入 `release/perf-native.txt`）。2026-12-29 实测：MSI 1,576,960 字节，Setup 1,754,112 字节，`dist\秘境星仪\` 30 个文件 2,692,589 字节。
>
> **构建顺序（v2.2.0，历史）**：`node scripts/gen-cursors.js`（可选 `--check` 校验；`native/cursors/arrow.cur` / `hand.cur` 已随仓提交）→ `scripts/build-native.ps1`（检查并嵌入两个 `.cur` 资源，`BUILD_OK`）→ `scripts/build-msi.ps1` → `scripts/build-setup.ps1` → `node scripts/verify-setup.js`（27 项核验，输出 `SETUP_VERIFY_OK`）；可选 `node scripts/smoke.js`（37 项必需检查，`SMOKE_OK`）与 `node scripts/perf.js`（约 60 s，`PERF_OK`，写入 `release/perf-native.txt`）。2026-12-29 实测：`--check` 输出 `CHECK_OK`，MSI 1,556,480 字节，Setup 1,733,632 字节。
>
> **v2.1.1 新特性索引（历史）**：主题星盘自定义光标（独立浏览器预览 `html.mj-custom-cursor` 自绘星盘光标，基础区域 `cursor: none`，四套主题 data-URI SVG 星盘，交互控件 `var(--mj-cursor-pointer)`、文本输入 `text`、`#loader` 始终 CSS 星盘；空闲 3.6 s 由 `html.mj-cursor-idle` 交还 CSS 静态星盘、唤醒时抬升星环 alpha ≥0.85 再撤回；恢复系统指针覆盖出窗 / 失焦 / 页面隐藏 / 拖拽出窗松手 / 碎屏退出）；宿主模式绝不隐藏系统指针，仅 `cursor.interactive`（桌面层且命中 `panel.HitRects` 交互区）时在 `#mj-fx-canvas` 叠加 30 px 主题星盘并跳过空闲淡出、点击可唤回；`InputForwarder` `cursor` 消息新增 `interactive`，preload 四参数转发 `onCursor(x, y, inside, interactive)`；smoke 必需检查 19→21（`fxCursorThemeOk`、`fxCursorHostNoHideOk`）；版本 2.1.1 与新 ProductCode。
>
> **v2.1.0 新特性索引（历史）**：启动加载排版（「秘境星仪 / 正在唤醒神圣几何法阵...」）；`app/fx.css` + `app/fx.js`（鼠标拖尾 / 微准星、点击特效、`#mj-fx-canvas`、空闲休眠）；首次启动引导卡片 `#mj-onboard` 与 `?` 按钮 `#btn-guide` 重播；宿主 → 页面消息 `cursor` / `clickEffect` / `exitShatter` 与页面 → 宿主 `exitShatterDone`，宿主 `Exiting` 谓词与 3000 ms 兜底；preload `hitRects` 纳入引导卡片；安装引导程序自绘向导 UI 与真实退出码（0 / 3010 / 1641 / 1602）；版本 2.1.0 与 ProductCode `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`。
>
> **v2.3.0 新特性索引（自动更新与更新提示）**：`native/UpdateManager.cs` 后台单线程更新器（10 状态、GitHub Releases latest 检查、`MijingXingyi-<ver>-x64.msi` 下载 + `SHA256SUMS.txt` 校验、安装守候与重启）；启动 20 s 后首次自动检查、之后每 24 h；发现新版本自动下载并校验，就绪后在页面更新区（`#update-section` / `#update-banner`）、托盘菜单（「检查更新」「自动检查更新」「自动安装更新」与动态更新项）与托盘气泡提示；`autoCheck` 默认开、`autoInstall` 默认关；`--check-update` 一次性 JSON CLI；页面消息 `checkUpdate` / `downloadUpdate` / `installUpdate` / `setUpdateSetting` / `openUpdateNotes` 与宿主 `updateStatus`；preload `window.__MJ_HOST__.update` 与 `mj-update-status` 事件；设置文件 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt` 与更新目录 `%LOCALAPPDATA%\MijingXingyi\updates\`；测试隔离环境变量 `MIJING_TEST_NO_UPDATE` / `MIJING_UPDATE_API` / `MIJING_UPDATE_DIR` / `MIJING_UPDATE_*_DELAY_MS`；`scripts/smoke-update.js` 离线 mock 端到端测试；`HostContext.cs` 补发标记修复（仅导航开始 / 重建 / 重建窗口 / 解锁 / reload 重置）；版本 2.3.0 与新 ProductCode `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`。详见文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」。
>
> **v2.2.0 新特性索引（历史，黑曜鎏金整体打磨）**：黑曜鎏金系统光标（`native/CursorManager.cs` + `scripts/gen-cursors.js` + `native/cursors/`，托盘与控制台双入口可开关，退出 / 异常 / `--restore-cursors` 自动恢复）；构图与光影重构（`MJ_LAYOUT` 构图配置、UnrealBloom 参数与构造顺序修正、暗角 `#mj-vignette`、鎏金环色与贴图细节）；氛围动态与 3D 视差（金尘粒子星场 + 中景 / 前景尘、呼吸动画、`mj-pointer` / `__MJ_FX__.pointer`）；低占用与前台全屏自动暂停（800 ms 全屏检测、`fullscreenApp`、`mj-fullscreen-app` / `mj-power-off`、`shouldSuspendRendering()`）；碎屏动画润色（`T_CRACK` / `T_HOLD` / `T_TOTAL`、`exitShatterDone` 单次防重与 2400 ms 看门狗）。详见文末「v2.2.0 更新记录（v2.1.1 之后，「黑曜鎏金」整体打磨）」。
>
> **v2.1.0 历史交付物（已由 2.3.0 取代）**：`release/秘境星仪-2.1.0-x64.msi`（1,503,232 字节，约 1.43 MB，SHA256 `FEC8CBFD9132C728BB3900239F2FBDF4874E677F351C3A245E4F942C23040AD2`）；`release/秘境星仪-2.1.0-x64-安装.exe`（1,680,384 字节，约 1.60 MB，SHA256 `9213D74A3A02AC00968A1511D598A20E855F633137666F3E1F09B0C9793322D8`），`dist\秘境星仪\` 30 个文件共 2,424,507 字节（2.31 MB）。v2.1.0 安装包不再随仓库 `release/` 提供，GitHub Releases 的 v2.1.0 tag 仍保留其资产。
>
> **v2.0.0 历史交付物（v2.0.0 历史）**：`release/秘境星仪-2.0.0-x64.msi`（1,490,944 字节）；`release/秘境星仪-2.0.0-x64-安装.exe`（1,644,032 字节，ProductCode `{D8A282C6-F66F-4BB3-B5D1-7AE97265B017}`），已由 2.3.0 取代。
>
> 本文件是本次重构的协作契约与历史记录，保留并在 README 中引用。文中提到的 `electron/*.js`、`scripts/afterPack.js` 均为重构前的旧版文件，已随 v2.0.0 移除，仅作对照说明；现行实现见 `native/`、`installer/`、`scripts/build-*.ps1`。
>
> 注：下文「目标」一节对常驻内存的预估偏乐观——实测高负载 WebGL 页面下，系统 WebView2 运行时子进程内存与旧版内置 Chromium 接近（v2.3.0 实测宿主自身约 48.8 MiB，含 WebView2 子进程的 7 进程树约 1,108.2 MiB，旧 Electron 1.3.1 为 4 进程约 1,198.0 MiB）；完整实测数据见 README「性能实测」小节与 `release\perf-native.txt`。页面渲染循环已按 ≥15.5 ms 间隔节流（约 60 fps 封顶，v2.3.0 实测实际渲染约 55.26 fps），并暴露 `window.__mjRendered` 供性能采样统计实际渲染帧。

## 目标

用「极小的 C# 原生宿主 + 系统 WebView2 运行时」替换 Electron：

- 安装包体积：112 MB → 约 1.5–2.5 MB。
- 常驻内存：Electron 数百 MB → WebView2 共享运行时约 100–150 MB，宿主 exe < 20 MB。
- 功能与体验完全一致：全屏桌面壁纸层挂载（图标之下）、右下角交互控制台自动淡隐/悬停浮现、鼠标拖拽旋转、滚轮缩放、托盘（开机自启 / 重新加载 / 退出）、单实例。
- 版本号：**2.0.0**（v2.0.0 历史；当前版本为 2.3.0，见文末「v2.3.0 更新记录」）；MSI 沿用 UpgradeCode `3f6b1c9a-72d4-4e8b-9a15-6c2d5e8f4b70`，实现从 Electron 1.x 的 MajorUpgrade 自动升级卸载。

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
  UpdateManager.cs         自动更新器（v2.3.0 新增：检查 / 下载 / 校验 / 安装守候）
  CursorManager.cs         系统光标管理（v2.2.0 新增）
  cursors/*.cur            黑曜鎏金光标资源（v2.2.0 新增，随仓提交）
  web/preload.js           宿主 ↔ 页面桥接（含 window.__MJ_HOST__.update）
dist/秘境星仪/              构建产物（git 忽略；v2.3.0 为 30 个文件 2,692,589 字节）
  秘境星仪.exe             v2.3.0 为 516,096 字节
  Microsoft.Web.WebView2.Core.dll
  Microsoft.Web.WebView2.WinForms.dll
  WebView2Loader.dll
  app/                     app/ 的完整副本
scripts/build-native.ps1   编译宿主 + 暂存 dist
scripts/build-msi.ps1      调用 build-native.ps1 + heat/candle/light 生成 MSI
scripts/build-setup.ps1    编译 installer/Setup 为 EXE 安装引导程序（内嵌 MSI）
scripts/gen-cursors.js     生成 / 校验 native/cursors/*.cur（v2.2.0 新增）
scripts/verify-setup.js    核验 EXE 安装引导程序（内嵌 MSI 一致性、参数、图标、版本信息、残留）
scripts/smoke.js           CDP 冒烟测试（v2.3.0 为 42 个检查键、41 项必需，含 4 项更新检查）
scripts/smoke-update.js    自动更新离线 mock 端到端测试（v2.3.0 新增；不联网）
scripts/perf.js            性能采样（冷启动 / 内存 / CPU / 渲染帧率 / 产物大小）
installer/Product.wxs      WiX 源
installer/wix/*.wxl        中英文本地化
installer/Setup/Program.cs EXE 安装引导程序源码（WinExe，C# 5）
installer/Setup/setup.manifest  引导程序清单（asInvoker、DPI 感知）
installer/license.rtf      （可选）许可文本
release/秘境星仪-2.3.0-x64.msi   当前 MSI（git 忽略）
release/秘境星仪-2.3.0-x64-安装.exe  当前 EXE 安装引导程序，内嵌同一份 MSI（git 忽略）
release/stage-2.3.0/       Release 资产暂存目录（git 忽略）：MijingXingyi-2.3.0-x64-Setup.exe、MijingXingyi-2.3.0-x64.msi、SHA256SUMS.txt、notes-v2.3.0.md
.cache/                    构建缓存（git 忽略）
```

构建顺序：`gen-cursors.js --check` → `build-native.ps1` → `build-msi.ps1` → `build-setup.ps1`（`build-setup.ps1` 用系统 `csc.exe` 以 `/win32icon:assets\icon.ico` 编译，并把 MSI 以资源 `MijingXingyiSetup.EmbeddedMsi` 内嵌）→ `verify-setup.js` → `smoke.js` → `smoke-update.js`（可选 `perf.js`）。`build-msi.ps1` 内部会调用 `build-native.ps1`；`smoke.js` 与 `smoke-update.js` 均通过 CDP 驱动 `dist` 产物，不要并发执行。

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
  - v2.2.0 起另有「黑曜鎏金系统光标」开关项；v2.3.0 起另有更新相关项：动态更新项（按状态显示「发现新版本 vX，点击安装更新」「更新 vX 失败，点击重试」等）、「检查更新」、「自动检查更新」与「自动安装更新」。
- 开机自启：`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名「秘境星仪」，值 `"<exe完整路径>"`。行为对齐旧 `electron/main.js`（首次运行是否默认写入自启、托盘勾选读写规则以旧版为准）。
- 第二个实例触发时弹出托盘气泡「秘境星仪已在运行」。
- 日志：`%LOCALAPPDATA%\MijingXingyi\host.log`（v2.3.0 起超过 512 KB 时截断重写，`native/Log.cs` `MAX_LOG_BYTES = 512 * 1024`），记录启动、WebView2 版本、挂载拓扑、重建原因、输入/CDP 异常、退出，以及 v2.3.0 的 `[update]` 日志标签（初始化、调度、检查结果、下载/校验、安装守候）。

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

> 本节为 **v2.1.0 历史更新记录**，保留原文不变；v2.1.0 的 MSI 与 Setup 已由 2.1.1 的对应文件取代（随后又被 2.2.0、2.3.0 取代），当前版本信息、ProductCode 与产物以文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」为准。
>
> 本节记录 v2.1.0 相对上文 v2.0.0 规格的新增与变更。上文正文保留为 v2.0.0 历史；凡与本节冲突之处（产物名、ProductCode、安装引导界面、退出流程等），以本节及文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」为准。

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

## v2.1.1 更新记录（v2.1.0 之后，历史）

> 本节为 **v2.1.1 历史更新记录**，保留原文不变；v2.1.1 的 MSI 与 Setup 已由 2.2.0 的对应文件取代（随后又被 2.3.0 取代），v2.1.1 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面。当前版本信息、ProductCode、产物与性能数据以文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」为准。
>
> 本节记录 v2.1.1 相对 v2.1.0 的新增与变更。上文 v2.0.0 规格与「v2.1.0 更新记录（历史）」保留为历史；凡与上文冲突之处（ProductCode、产物名与哈希、cursor 协议、冒烟检查项），以本节及文末「v2.3.0 更新记录」为准。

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
>
> **已由 v2.2.0 取代（随后又被 v2.3.0 取代）**：v2.1.1 安装包不再随仓库 `release\` 提供；其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面（该页面已注明可从 1.x / 2.0.0 / 2.1.0 升级）。v2.2.0 的 ProductCode、产物大小与哈希见下文「v2.2.0 更新记录（历史）」，当前版本的 ProductCode、产物大小与哈希见文末「v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）」。

## v2.2.0 更新记录（历史，v2.1.1 之后，「黑曜鎏金」整体打磨；已由 v2.3.0 取代）

> 本节为 v2.2.0 历史更新记录，已由 v2.3.0 取代；以下记录 v2.2.0 相对 v2.1.1 的新增与变更，即「黑曜鎏金」整体打磨的发布版本。**v2.2.0 已发布**：版本号统一升至 2.2.0 / 2.2.0.0，已重建 MSI 与 Setup 并发布 GitHub Release；下方数据为 2026-12-29 对发布产物的实测。上文 v2.0.0 规格、「v2.1.0 更新记录（历史）」与「v2.1.1 更新记录（历史）」保留为历史；凡与上文冲突之处，以本节及文末 v2.3.0 更新记录为准（两者冲突之处以 v2.3.0 为准）。

### 1. 状态与范围

- **已发布版本 2.2.0**：`package.json` `version`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup\{Program.cs,setup.manifest}`、`installer/Product.wxs`、`scripts/build-msi.ps1` / `scripts/build-setup.ps1` 均已统一升至 2.2.0 / 2.2.0.0（详见下表）；`release\秘境星仪-2.2.0-x64.msi`（1,556,480 字节）与 `release\秘境星仪-2.2.0-x64-安装.exe`（1,733,632 字节）已重建发布，GitHub Release 资产为 `MijingXingyi-2.2.0-x64-Setup.exe`、`MijingXingyi-2.2.0-x64.msi`、`SHA256SUMS.txt`。v2.2.0 取代 v2.1.1；v2.1.1 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面。
- **发布产物**：`dist\秘境星仪\` 30 个文件、2,627,130 字节（约 2.5 MiB），宿主 exe 468,992 字节，3 个 WebView2 SDK DLL 共 947,280 字节（v2.1.1 为 30 文件 2,444,230 字节 / exe 392,704 字节）。
- **ProductCode / UpgradeCode**：新 ProductCode `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`；UpgradeCode 沿用 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`；`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"` 不变，支持从 1.x / 2.0.0 / 2.1.0 / 2.1.1 直接升级。卸载：`msiexec /x {ADCAC6B4-E731-44C3-A425-EF91435FE3D1} /qn`。
- 改动范围：原生宿主（系统光标管理、全屏检测、退出恢复）、页面（构图光影、氛围动态与视差、控制面板新开关、低占用与全屏暂停）、preload（宿主状态桥）、`fx.js` / `fx.css` 特效与星盘光标尺寸、构建脚本（光标资源生成与嵌入、版本号统一）、冒烟测试隔离。

### 2. 新增与变更文件

| 文件 | 当前大小（字节） | v2.2.0 变更要点 |
| --- | --- | --- |
| `package.json`、`native/Program.cs`（`APP_VERSION`）、`native/app.manifest`、`installer/Setup/Program.cs`、`installer/Setup/setup.manifest`、`installer/Product.wxs`、`scripts/build-msi.ps1`、`scripts/build-setup.ps1` | — | 版本号统一升至 2.2.0 / 2.2.0.0：`package.json` `version` 2.2.0、`APP_VERSION` `"2.2.0"`、清单 `2.2.0.0`、Setup 程序集 / 文件 / 产品版本 2.2.0.0（`OriginalFilename` 为 `秘境星仪-2.2.0-x64-安装.exe`）、`Product.wxs` `Version="2.2.0"` 与新 ProductCode `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`、构建脚本 `$productVersion = '2.2.0'` |
| `native/CursorManager.cs` | 12,936 | 新增：系统光标管理（设置持久化、嵌入资源解压、`LoadCursorFromFileW` + `SetSystemCursor` 接管、`SPI_SETCURSORS` 恢复、`RestoreHard`、测试隔离） |
| `native/cursors/arrow.cur`、`hand.cur` | 各 30,894 | 新增：三档 32 / 48 / 64 鎏金箭头与手型光标（`scripts/gen-cursors.js` 生成物，随仓提交） |
| `native/cursors/arrow.svg`、`hand.svg` | 2,362 / 5,039 | 新增：同 SDF 几何导出的矢量参考（64 px 档位） |
| `native/cursors/README.md` | 6,608 | 新增：生成方式、文件清单、尺寸与热区、设计分层、校验方法、PowerShell 5.1 加载 CUR 的坑、与宿主 / 页面的关系 |
| `scripts/gen-cursors.js` | 30,995 | 新增：零依赖生成 / 校验脚本（SDF 解析几何 + 8×8 超采样；`--check` 输出 `CHECK_OK`） |
| `scripts/build-native.ps1` | 7,231 | 编译前检查 `native\cursors\arrow.cur` / `hand.cur` 存在；csc 增加 `/resource:...,mijing.cursor.arrow.cur` 与 `/resource:...,mijing.cursor.hand.cur` |
| `native/Program.cs` | 11,205 | `--restore-cursors` 参数（先于 Mutex / UI，仅 `RestoreHard` 后返回 0）；注册 `ProcessExit` / `SetConsoleCtrlHandler` / `UnhandledException` / `ThreadException`；`CursorManager.Initialize()`；`cursorInitialized` 守卫与 `main-exit` 恢复 |
| `native/HostContext.cs` | 60,240 | 托盘「黑曜鎏金系统光标」项；`SetCursorEnabled` 统一入口；处理 `setCursor`、下发 `cursorSetting`；800 ms 全屏检测与 `fullscreenApp`；退出路径恢复光标 |
| `native/NativeMethods.cs` | 12,518 | 光标 / 全屏相关 P/Invoke 与常量：`LoadCursorFromFileW`、`SetSystemCursor`、`DestroyCursor`、`SystemParametersInfoW`、`SPI_SETCURSORS`、`OCR_NORMAL`、`OCR_HAND`、`GetForegroundWindow`、`GetWindowThreadProcessId`、`IsWindowVisible`、`GetClassNameW`、`GetWindowRect` |
| `native/web/preload.js` | 25,104 | `window.__MJ_HOST__` 状态桥；处理 `cursorSetting` / `fullscreenApp`；`#btn-cursor` 宿主模式捕获并上报 `setCursor` |
| `app/index.html` | 147,751 | `MJ_LAYOUT` 构图配置；Bloom / 曝光 / 暗角；金尘、呼吸、视差；`#btn-perf` / `#btn-cursor`；低占用与全屏暂停 |
| `app/fx.js` | 67,129 | `THEME_PALETTES` 追加字段；`HOST_CURSOR_DRAW_SIZE` 30 → 28；`__MJ_FX__.pointer` / `mj-pointer`；全屏暂停；碎屏常量与 `exitShatterDone` 防重 / 2400 ms 看门狗 / 独立预览 650 ms |
| `app/fx.css` | 18,914 | `#btn-cursor` 等新控件纳入星盘指针态；配套样式更新 |
| `scripts/smoke.js` | 79,420 | 注射 `MIJING_TEST_NO_SYSTEM_CURSOR=1`；`REQUIRED_CHECKS` 21 → 37 项；新增 `restoreSystemCursors(exe)`、宿主日志分段分析、`pointer` / 光标开关 / 低占用 / 全屏暂停探测与 `cursorRestore` 核验；修复 CSS Nesting 下探测样式规则的兼容问题 |
| `scripts/perf.js` | 42,327 | 实测复测并写入 `release/perf-native.txt`；基线注记已同步为 v2.2.0 30 文件 2,627,130 字节 / exe 468,992 字节；旧 Electron 清理调用 `terminateHost(child, { restoreCursors: false })`（其不支持 `--restore-cursors`），每次原生清理输出 `cursorRestore`，采样末尾统一兜底 `--restore-cursors` |

### 3. 新增与变更的宿主 ↔ 页面协议

宿主 → 页面（`PostToPage`，preload 转发 / 处理）：

- `{"type":"cursorSetting","enabled":true|false}`：宿主开关变化后下发；页面 `state` 首次到达时若未发送则补发（`SendHostStateToPage()`）；页面刷新 / 重建 / 附着成功后 `ResetPageStateFlags()` 重置已发送标记，下一次 `state` 重新下发。preload 收到后调 `setHostCursorEnabled(!!m.enabled, true)`：更新内部变量、同步 `window.__MJ_HOST__.cursorEnabled`、同步 `#btn-cursor` 的 `.active` / `aria-pressed`，并始终派发 `mj-cursor-setting`（`{enabled}`，宿主回发校正时即使值未变也派发）。
- `{"type":"fullscreenApp","active":true|false}`：全屏检测状态变化时下发（`SendFullscreenState()`）；锁屏 / 会话断开时若原为全屏则下发 `active:false`；同样在 `state` 首次到达时补发。preload 收到后调 `applyFullscreenApp(!!m.active)`：更新 `window.__MJ_HOST__.fullscreenApp`、切换 `document.documentElement` 的 `mj-fullscreen-app` 类，并派发 `mj-fullscreen-state`（`{active}`）。

页面 → 宿主（`window.chrome.webview.postMessage`）：

- `{"type":"setCursor","enabled":true|false}`：控制台「鎏金光标」按钮在宿主模式下的点击由 preload 捕获（document 捕获阶段委托，仅绑定一次），`preventDefault` + `stopImmediatePropagation` 后乐观切换（`setHostCursorEnabled(next, false)`）并上报；宿主侧 `enabled` 非 bool 时忽略，否则 `SetCursorEnabled((bool)enabled, "page")`，成功后回发 `cursorSetting` 校正。独立浏览器模式不拦截，按钮仅本地切换并 toast「系统光标仅在桌面端生效」。

preload 共享状态与事件：

- `window.__MJ_HOST__`：`{ cursorEnabled: bool（默认 true）, fullscreenApp: bool（默认 false） }`，`publishHostState()` 复用 / 创建该对象并写入；页面可同步读取或监听事件。
- `mj-cursor-setting`（`{enabled}`）与 `mj-fullscreen-state`（`{active}`）：`window` 上的 `CustomEvent`。
- `html.mj-fullscreen-app`：宿主全屏应用激活态；`html.mj-power-off`：页面低占用模式关闭态；`body.mj-exiting`：碎屏退出中。

其余既有消息（`cursor`、`clickEffect`、`exitShatter`、`exitShatterDone`、`state`、`log`、`hover`、`shown` 等）保持不变。

### 4. 系统光标生命周期（`native/CursorManager.cs`）

1. **持久化**：`%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`，内容 `enabled=1` / `enabled=0`（UTF-8，`WriteAtomic` 临时文件 + 原子替换）；缺失、空文件、读取异常或无法解析时一律默认开启。
2. **启动应用**：`Program.Main` 在 WebView2 Runtime 检查通过后、进入消息循环前调用 `CursorManager.Initialize()`（幂等）：读取设置并记录 `[cursor] initialized enabled=1|0`；开启时 `Apply()`。
3. **解压与接管**：`Apply()` 从嵌入资源读取 `mijing.cursor.arrow.cur` / `mijing.cursor.hand.cur`（缺失记 `[cursor] resource missing <name>`），解压到 `%LOCALAPPDATA%\MijingXingyi\cursors\arrow.cur` / `hand.cur`（目标已存在且字节长度一致时跳过重写）；`LoadCursorFromFileW` 加载后以 `SetSystemCursor` 替换 `OCR_NORMAL`(32512) / `OCR_HAND`(32649)，成功即由系统接管句柄；`SetSystemCursor` 失败时主动 `DestroyCursor` 释放。结果记 `[cursor] apply arrow=ok|skip hand=ok|skip`，失败日志还有 `load cursor failed` / `set system cursor failed` / `write cursor failed` / `apply cursor exception`。单个光标失败不影响另一个，失败静默降级为系统默认指针。
4. **统一开关入口**：`SetEnabled(want, source)` 线程安全（`lock (Sync)`）；未初始化时先读设置并补记 `initialized` 日志；`want=true` 调 `Apply()`，`want=false` 调 `Restore(source)`；随后写设置并记 `[cursor] enabled=1|0 source=page|tray`。托盘与控制台按钮共用此入口（`HostContext.SetCursorEnabled`）。
5. **恢复**：`Restore(reason)` 以 `SystemParametersInfoW(SPI_SETCURSORS=0x0057, 0, IntPtr.Zero, 0)` 还原系统默认指针方案，幂等、不抛异常，日志 `[cursor] restored reason=...`（调用返回 false 时补记 `restore call returned false`；异常记 `restore exception`）。`RestoreHard()` 专供崩溃 / 关机 / 进程退出线程：真实调用 `SPI_SETCURSORS`、不受测试隔离环境变量限制、使用 `Monitor.TryEnter(HardSync, 250 ms)` 防重入、任何情况下不抛异常，日志 `[cursor] restored reason=hard`。
6. **恢复钩子**（`native/Program.cs` 与 `native/HostContext.cs`）：
   - `--restore-cursors`：日志初始化后即判断，命中时仅执行 `CursorManager.RestoreHard()` 并返回 0，不抢单实例 Mutex、不创建窗口 / 托盘、不弹窗；用于光标残留时的离线恢复。
   - `AppDomain.ProcessExit`（`OnProcessExit`）与 `SetConsoleCtrlHandler`（`OnConsoleCtrl`）→ `RestoreHard()`；委托保存为静态字段防 GC。
   - `AppDomain.UnhandledException` → `RestoreHard()`；`Application.ThreadException` → `Restore("thread-exception")`。
   - 主流程：`Application.Run(ctx)` 正常返回后、释放 `HostContext` 前调 `Restore("main-exit")`，随后再调一次（幂等）；`finally` 中仅当本实例调用过 `Initialize()`（`cursorInitialized`）时再调 `Restore("main-exit")`——第二实例不会误恢复主实例的光标。
   - 托盘退出（`HostContext`）：碎屏分支 `QuitApp()` 在投递 `exitShatter` 之前调用 `Restore("quit-shatter")` 并停止 `fullscreenTimer`；`FinishQuit()` 调用 `Restore("finish-quit")`；`Cleanup()` 最早期调用 `Restore("cleanup")`。
7. **测试隔离**：环境变量 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 时，`Apply()` 只记 `[cursor] test-mode skip-apply enabled=1`（不写 `%LOCALAPPDATA%` 下的光标文件与设置），`Restore(reason)` 只记 `[cursor] test-mode skip-restore reason=...`，`WriteSetting` 直接跳过；`RestoreHard()` 与 `--restore-cursors` 不受该环境变量限制，始终真实恢复。该变量仅用于自动化测试，正常使用无需设置。
8. **托盘菜单**：顺序为 `开机自启` / `黑曜鎏金系统光标`（`CheckOnClick=false`，Click → `OnCursorMenuClick` → `SetCursorEnabled(!CursorManager.Enabled, "tray")`）/ 分隔符 / `重新加载` / 分隔符 / `退出`；菜单 `Opening` 时同步 `loginMenuItem.Checked` 与 `cursorMenuItem.Checked = CursorManager.Enabled`。开关变化后宿主回发 `cursorSetting` 校正页面按钮。
9. **已知限制**：部分安全软件（如 360 安全卫士）可能拦截未签名程序调用 `SetSystemCursor`，表现为托盘已勾选但系统指针未变化（日志见 `set system cursor failed`）；此时 `--restore-cursors` 可恢复默认。Windows PowerShell 5.1 的 `System.Drawing.Icon` 无法加载 CUR（包含系统自带 `.cur`），不能以此判定 `.cur` 有效性，详见 `native/cursors/README.md`。

### 5. 前台全屏检测（`native/HostContext.cs`）

- 定时器 `fullscreenTimer` 间隔 `FULLSCREEN_INTERVAL_MS = 800 ms`，仅在 `attached && !locked && !Exiting` 时检测（附着成功后 `StartFullscreenTimer()`；`QuitApp` 碎屏分支与 `Cleanup` 停表；页面刷新 / 重建后重置补发标记）。
- `DetectForegroundFullscreen()`：取 `GetForegroundWindow()`，依次排除：空句柄；本进程窗口（`GetWindowThreadProcessId` 等于当前 PID）；不可见窗口（`IsWindowVisible`）；shell / 桌面类窗口（`Progman`、`WorkerW`、`Shell_TrayWnd`、`Shell_SecondaryTrayWnd`、`Windows.UI.Core.CoreWindow`，不区分大小写）。随后 `GetWindowRect` 与 `Screen.FromHandle(hwnd).Bounds` 比较，四边容差 `FULLSCREEN_TOLERANCE_PX = 2 px`：左 / 上 ≤ 边界 + 2 且右 / 下 ≥ 边界 − 2 判为全屏应用。
- 状态变化时记日志 `[fullscreen] active=1 hwnd=0x... class=...` / `[fullscreen] active=0`，并下发 `{"type":"fullscreenApp","active":bool}`（`SendFullscreenState()`，成功置 `fullscreenSent`）。锁屏 / 会话断开时若处于全屏态则置 `fullscreenActive = false`、记 `[fullscreen] active=0` 并下发 `fullscreenApp(active:false)`。
- 页面侧不自行检测全屏，仅消费 `fullscreenApp` / `html.mj-fullscreen-app`。

### 6. 页面场景、构图与控件（`app/index.html`）

- **构图配置** `MJ_LAYOUT`：默认 `centerXRatio: 0.55`（clamp 0.54–0.56）、`centerYOffsetRatio: 0.02`（clamp −0.06–0.08）、`outerScale: 0.93`（clamp 0.92–0.95），可由加载前设置 `window.__MJ_CONFIG__` 覆盖。`applyCameraViewOffset()` 用 `camera.setViewOffset(w, h, -dx, dy, w, h)` 将主体右移 `dx = w * (centerXRatio - 0.5)`、上移 `dy = h * centerYOffsetRatio`（避开底部任务栏与左侧图标区）；`ringsGroup.scale.setScalar(layout.outerScale)`；`idealCameraDist = Math.max(10.8, outermostRadius * 2.92)`。
- **光影**：`BLOOM_RADIUS = 0.62`、`BLOOM_THRESHOLD = 0.72`、`TONE_EXPOSURE = 1.04`、`RING_EMISSIVE_BASE = 1.32`、`SPHERE_EMISSIVE_BASE = 1.22`；修正 `UnrealBloomPass` 构造顺序为 `(resolution, strength, radius, threshold)`（three r169）。「黑曜鎏金」环色改为香槟金 → 鎏金 → 暗铜渐变，环 / 球贴图增加细刻度、纵向冷暖、倒角高光与蚀刻线；球体保留双层 Fresnel 边缘光晕；天空 shader 加入金雾层。新增 `#mj-vignette` 暗角与左侧雾气覆盖层（`position: fixed; inset: 0; z-index: 20; pointer-events: none`，对齐 `55% 48%` 视觉中心；`body.mj-exiting #mj-vignette` 0.2 s 淡出为 0）。
- **氛围动态与 3D 视差**：远景星辰 `starField` 1500 颗（极缓慢漂移 + 轻柔闪烁）；中景金尘 `midDustSystem` 150 颗（半径 15–33、opacity 0.20、drift 0.35、speed 0.55、softness 2.2）；近景金尘 `foreDustSystem` 120 颗（半径 4.5–14、opacity 0.40、drift 0.6、speed 1.0、softness 1.45）。两层金尘由 `buildDustLayer()` 以 `ShaderMaterial` 生成，属性 `aSize / aPhase / aShade`，uniform `uTime / uPixelRatio / uColor / uOpacity / uDrift / uSpeed / uSoftness`。呼吸动画：星环层周期 11.0 / 13.5 / 15.5 s，能量节点与全息层按 `9.0 + ((i * 1.9) % 7.0)`（9–16 s）呼吸（emissive / holo / sigil 缩放与透明度小幅起伏）。视差：`readPointerTarget()` 优先读 `window.__MJ_FX__.pointer`，缺失时回退 `mj-pointer` 事件缓存；`inside=false` 时目标归零；阻尼系数 `1 - exp(-2.6 * delta)`。
- **控制面板新控件**：`#desktop-toggles`（`grid grid-cols-2 gap-2 mb-3.5`）内新增 `#btn-perf`「低占用」（默认 `active` + `aria-pressed="true"`，title「前台全屏应用时自动暂停渲染，降低占用」）与 `#btn-cursor`「鎏金光标」（默认 `active` + `aria-pressed="true"`，title「桌面端显示鎏金系统光标」）。
- **低占用与全屏暂停**：`isLowPowerEnabled()` = `html` 无 `mj-power-off` 类（默认开启，`state.lowPower = true`）；`setLowPower(enabled, silent)` 切换 `mj-power-off`（存在 = 关闭）、按钮 `active` / `aria-pressed`，调用 `resetRenderBaseline()`，非静默时 toast「低占用模式已开启 / 已关闭」。`initPowerState()` 读取 `window.__MJ_HOST__.fullscreenApp` 与 `html.mj-fullscreen-app` 初始化 `state.lowPower` / `state.hostFullscreen` / `state.suspended`，在 `initScene()` 末尾调用。`shouldSuspendRendering()`：`document.hidden` 为真时跳过；`state.isPaused`（手动暂停）时保留静态渲染不跳过；低占用关闭时不跳过；碎屏退出（`body.mj-exiting`）期间不跳过；否则当前台全屏应用激活时跳过渲染。跳过期间 `__mjRendered` 不递增，rAF 继续检测恢复；恢复时调用 `resetRenderBaseline()`（`clock.start()` + `__mjFt = 0`）避免时间跳变。监听 `mj-fullscreen-state`（`active=false` 时调用 `resetRenderBaseline()`）与 `visibilitychange`（重新可见时 `resetRenderBaseline()`）。
- **`#btn-cursor` 点击**：宿主模式（存在 `window.chrome.webview`）直接 return，由 preload 捕获并上报 `setCursor`；独立浏览器模式本地切换按钮状态并 toast「系统光标仅在桌面端生效」。

### 7. 前端特效与星盘光标（`app/fx.js`、`app/fx.css`）

- `THEME_PALETTES` 四套主题均追加 `champagne / champagneRgb / bronze / bronzeRgb / obsidian / obsidianRgb / spark / sparkRgb` 字段，供场景金尘与特效取色。
- 宿主交互叠加星盘 `HOST_CURSOR_DRAW_SIZE` 由 30 px 收紧为 28 px；`#btn-cursor` 纳入独立模式星盘指针态。
- 指针归一化：`window.__MJ_FX__.pointer = { x, y, inside }`（x / y ∈ [-1, 1]，原点为视口中心）；归一化坐标首次变化或变化量 ≥ `POINTER_EMIT_EPS = 0.012` 时派发 `mj-pointer`（`{x, y, inside}`）自定义事件；宿主 `onCursor` 与独立模式 `pointermove` 均更新；离开视口 / 失焦时归零且 `inside=false`。
- 全屏低占用暂停：`isPowerSavingPause()` = `html.mj-fullscreen-app && !html.mj-power-off && !isExiting()`；命中时清空一次运行时特效残留后休眠（跳过更新与绘制），由 `mj-fullscreen-state` 事件、`html` 类 `MutationObserver` 或新输入经 `wakeLoop()` 唤醒；碎屏退出期间不暂停、保持全帧率。
- 碎屏退出：`T_CRACK = 0.38`（裂纹扩散）、`T_HOLD = 0.56`（定格蓄力）、`T_TOTAL = 1.66`（碎片坠落淡出结束）；`finishShatter()` 以 `doneCalled` 防重、try/catch 兜底并保证 `exitShatterDone` 只发一次（`hostExitNotified`）；宿主退出新增 2400 ms 看门狗，超时强制收尾并回发，避免宿主苦等 3000 ms 兜底；独立浏览器预览结束后 650 ms 移除 `body.mj-exiting`。

### 8. 构建与核验（v2.2.0，2026-12-29 实测）

1. `node scripts/gen-cursors.js --check` 只校验不写盘，实测输出 `CHECK_OK`（退出码 0）。脚本零依赖，仅用 Node 内置 `fs` / `path`；`native/cursors/*.cur` 与 `.svg` 已随仓提交。
2. `scripts/build-native.ps1`：编译前检查 `native/cursors/arrow.cur`、`hand.cur` 是否存在（缺失即 throw）；csc 增加 `/resource:native\cursors\arrow.cur,mijing.cursor.arrow.cur` 与 `/resource:native\cursors\hand.cur,mijing.cursor.hand.cur`；清空重建 `dist\秘境星仪\`，输出文件清单、文件数与合计并打印 `BUILD_OK`。实测产物 30 个文件、2,627,130 字节，宿主 exe 468,992 字节，3 个 WebView2 SDK DLL 共 947,280 字节。
3. `scripts/smoke.js`：启动宿主时注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1`，测试过程不触碰真实系统光标、不写光标设置；`restoreSystemCursors(exe)` 在收尾时执行 `exe --restore-cursors` 作为兜底真实恢复（`terminateHost` 返回 `cursorRestore` 结果）。`REQUIRED_CHECKS` 由 21 项扩展为 37 项，在原有 `hrefOk` … `cleanupOk` 之外新增 16 项：`togglesPresentOk`、`togglesInitialStateOk`、`vignetteOk`、`layoutConfigOk`、`fxApiNamesOk`、`fxPointerOk`、`hostBridgeOk`、`cursorToggleHostOk`、`perfToggleOk`、`fullscreenPauseOk`、`exitShatterGuardOk`、`cursorLogOk`、`cursorTestModeLogOk`、`cursorRestoreLogOk`、`cursorCleanupOk`、`cursorCliOk`。实测 37/37 通过、输出 `SMOKE_OK`（含 `cursorCleanupOk`、`cursorCliOk`）；日志新增 `[cursor]` 行包含 `initialized enabled=1`、`test-mode skip-apply enabled=1`、`enabled=0|1 source=page`、`test-mode skip-restore reason=page`、`restored reason=hard`，`host.log` 尾部 40 行 WARN/ERROR 为 0。
4. `scripts/perf.js`：实测输出 `PERF_OK` 并写入 `release/perf-native.txt`；基线核对注记已同步为「2.2.0 黑曜鎏金（含黑曜鎏金原生系统光标 cursors 资源 + CursorManager、全屏应用检测、暗角与指针 API 视觉增强）应为 30 文件 2,627,130 字节，exe 468,992 字节」，与 [2] 实测一致；清理确认每次 `terminateHost` 输出 `cursorRestore=OK(exit=0, 55–60 ms)`，采样末尾兜底 `--restore-cursors` exit=0 / 40 ms，无残留进程，`cursor-setting.txt` 不存在。数据见第 9 节。
5. `scripts/build-msi.ps1 -SkipNative` → `release\秘境星仪-2.2.0-x64.msi`（1,556,480 字节，约 1.48 MB，SHA256 `A48EE8AA1CB3979C5C4F24DE7CF6FC65DFBB802BAD5FE23BC3FCE9066C6E16FC`）。
6. `scripts/build-setup.ps1` → `release\秘境星仪-2.2.0-x64-安装.exe`（1,733,632 字节，约 1.65 MB，SHA256 `0A2C963D636F0B5901E9FCD4C539E9AF43252456D7C9A723F8B11D073B89C1EB`，徽标 `v2.2.0 · x64`，内嵌同一份 MSI，按 `MijingXingyi-2.2.0-x64.msi` 校验）。
7. `node scripts/verify-setup.js` → 27 项检查全部通过，输出 `SETUP_VERIFY_OK`；`build-setup.ps1` 的 `-Msi` / `-OutFile` 默认值同步为 2.2.0。
8. 静默安装 / 升级 / 卸载实测（2026-12-29）：在已安装 v2.1.1 的机器上 `msiexec /i release\秘境星仪-2.2.0-x64.msi /qn /norestart` → 退出码 0，文件更新为 2.2.0（`秘境星仪.exe` 468,992、`app\index.html` 147,751、`fx.css` 18,914、`fx.js` 67,129），旧 2.1.1 产品注册项被 MajorUpgrade 清除；`release\秘境星仪-2.2.0-x64-安装.exe /quiet /norestart` → 退出码 0；`msiexec /x {ADCAC6B4-E731-44C3-A425-EF91435FE3D1} /qn /norestart` → 退出码 0，安装目录、Products 注册键、图标目录、Setup 临时目录、`cursor-setting.txt` 均无残留，无残留进程。

### 9. 性能实测（v2.2.0，2026-12-29）

环境：Windows 11 x64（10.0.26300），20 逻辑核，WebView2 Runtime 159.0.0.0，Node v26.12.1，屏幕 1920×1200（CSS 1536×960 @ DPR 1.25）；2026-12-29T00:02:44Z–00:03:41Z UTC 实测，来源 `release/perf-native.txt`。

| 指标 | v2.2.0（2026-12-29） | 旧版 Electron（同文件对比参考） |
| --- | --- | --- |
| 冷启动 spawn→target | 平均 415.0 ms（387–459，n=3） | 228.0 ms |
| 冷启动 spawn→就绪 | 平均 954.3 ms（936–984，n=3） | 2440.0 ms |
| spawn→下一帧 | 平均 963.3 ms（946–992） | — |
| 空闲宿主 WorkingSet / Private | 47.3 MiB / 27.7 MiB | 154.9 MiB / 114.7 MiB |
| 空闲子进程 WS / Private | 1063.4 MiB / 842.0 MiB（6 个） | 1094.1 MiB / 975.9 MiB（3 个） |
| 空闲进程树 WS / Private | 1110.8 MiB / 869.7 MiB（7 进程） | 1249.0 MiB / 1090.6 MiB（4 进程） |
| 10 s 窗口末快照（参考） | 进程树 WS 1097.3 MiB | WS 1139.1 MiB / Private 979.4 MiB |
| 空闲 CPU（约 10 s 窗口，单核口径） | 33.93%（宿主 0.30% + 子进程 33.63%；10.314 s 窗口，3.500 s CPU） | 142.74%（宿主 2.85% + 子进程 139.89%；10.399 s 窗口，14.844 s CPU） |
| 渲染帧率 | 54.99 fps（165 帧 / 3000.7 ms，rAF 496 次） | 98.49 fps（rAF 回调 296 帧 / 3005.3 ms） |
| 构建产物 | `dist\秘境星仪\` 30 文件 2,627,130 字节；exe 468,992 字节；3 个 WebView2 SDK DLL 共 947,280 字节 | — |

注：渲染帧率口径同 v2.1.0（`window.__mjRendered` 实际渲染帧；旧版 Electron 为 rAF 回调口径）。清理确认：每次 `terminateHost` 输出 `cursorRestore=OK(exit=0, 55–60 ms)`，末尾兜底 `--restore-cursors` exit=0 / 40 ms，`host.log` 尾部 40 行 WARN/ERROR 为 0，无残留进程，`cursor-setting.txt` 不存在（`MIJING_TEST_NO_SYSTEM_CURSOR=1`）。前一次采样（2026-12-28 23:57–23:58 UTC，保留作参考）：spawn→target 平均 439.0 ms（410–460）、就绪平均 1213.7 ms（983 / 1674 / 984）、宿主 WS/Private 47.5 / 28.0 MiB、子进程 1100.8 / 880.0 MiB、进程树 1148.3 / 908.0 MiB、10 s 末 48.2 / 1062.3 / 1110.4 MiB、空闲 CPU 39.29%（0.30% + 38.99%；10.379 s / 4.078 s）、55.31 fps（166 帧 / 3001.2 ms，rAF 496）；旧版 Electron 为 224.0 ms / 1869.0 ms / 130.88% / 81.60 fps。两次差异主要来自整机负载波动，以上为当次实测值。

### 10. 已知限制与待办

- 360 等安全软件可能拦截未签名程序调用 `SetSystemCursor`，导致系统光标未切换（日志 `set system cursor failed`）；`--restore-cursors` 可恢复默认。
- 发布产物（MSI 与 Setup）未做代码签名，Windows SmartScreen 可能对首次下载的安装包提示「未知发布者」。
- Windows PowerShell 5.1 的 `System.Drawing.Icon` 无法加载 CUR（包括系统自带 `.cur`），`native/cursors/README.md` 提供 `LoadCursorFromFile` 校验方法。
- 独立浏览器预览模式下「鎏金光标」仅提示「系统光标仅在桌面端生效」，不会替换系统指针。
- 自动化测试未覆盖的范围：真实系统光标的视觉外观对比；真实碎屏退出流程（仅校验函数 / 常量存在、非退出态无 `body.mj-exiting`、`exitShatterDone` 防重）；宿主真实前台全屏窗口检测（仅验证页面 class 驱动暂停与恢复）；`MJ_LAYOUT.outerScale` 与默认 `centerYOffsetRatio` 处于模块作用域，无法从外部直接读取（仅在 `__MJ_CONFIG__` 显式覆写时校验范围，默认 `centerXRatio` 由暗角规则 `at 55% 48%` 间接验证）；原生输入通道路径与生产环境（不设 `MIJING_TEST_NO_SYSTEM_CURSOR`）下的真实光标替换 / 恢复仅经 `--restore-cursors` CLI 实测，未在冒烟测试中真实切换系统光标。静默安装、静默升级（v2.1.1 → 2.2.0）与静默卸载已实测通过（退出码 0、无残留），交互式向导逐页点击与多用户 / 多显示器场景未做完整回归；全屏检测仅针对前台窗口，性能数值随整机负载波动。

### 11. 文档同步

- `README.md`：顶部状态与下载表（哈希、ProductCode、升级与 FAQ、路径 2.1.1 → 2.2.0）、功能特性、架构说明与架构对比表、性能实测（2.2.0，黑曜鎏金）、原生宿主模块、页面场景与构图、前端资源优化、安装器、从源码构建、目录结构、常见问题、版本历史（`2.2.0（v2.2.0 发布时标注为已发布版本，黑曜鎏金整体打磨）`；2.1.1 标为历史版本）与相关文档已同步到 v2.2.0 发布状态。
- `native/cursors/README.md`：更新「与宿主 / 页面的关系」中宿主文件指向（`CursorManager.cs`、嵌入资源、`--restore-cursors`、测试隔离）与 `THEME_PALETTES` 字段名。

## v2.3.0 更新记录（v2.2.0 之后，自动更新与更新提示）

> 本节记录 v2.3.0 相对 v2.2.0 的新增与变更，即「自动更新与更新提示」的发布版本，为当前最新版本的权威说明。**v2.3.0 已发布**：版本号统一升至 2.3.0 / 2.3.0.0，已重建 MSI 与 Setup 并发布 GitHub Release；下方数据为 2026-12-29 对发布产物的实测。上文 v2.0.0 规格、「v2.1.0 更新记录（历史）」「v2.1.1 更新记录（历史）」与「v2.2.0 更新记录（历史）」保留为历史；凡与上文冲突之处，以本节为准。

### 1. 状态与范围

- **已发布版本 2.3.0**：`package.json` `version`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup\{Program.cs,setup.manifest}`、`installer/Product.wxs`、`scripts/build-msi.ps1` / `scripts/build-setup.ps1` 均已统一升至 2.3.0 / 2.3.0.0（详见第 2 节）；`release\秘境星仪-2.3.0-x64.msi`（1,576,960 字节）与 `release\秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节）已重建发布，GitHub Release 资产为 `MijingXingyi-2.3.0-x64-Setup.exe`、`MijingXingyi-2.3.0-x64.msi`、`SHA256SUMS.txt`（小写哈希、两空格分隔，Setup 在前 MSI 在后）；暂存目录 `release\stage-2.3.0\` 存放上述三个资产与 `notes-v2.3.0.md`。v2.3.0 取代 v2.2.0；v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面。
- **发布产物**：`dist\秘境星仪\` 30 个文件、2,692,589 字节（约 2.57 MiB），宿主 exe 516,096 字节，3 个 WebView2 SDK DLL 共 947,280 字节（与 v2.2.0 持平）。
- **ProductCode / UpgradeCode**：新 ProductCode `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`；UpgradeCode 沿用 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`；`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"` 不变，支持从 1.x / 2.0.0 / 2.1.0 / 2.1.1 / 2.2.0 直接升级（各历史 ProductCode 见第 4 节）。卸载：`msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn`。
- 改动范围：原生宿主自动更新器（`UpdateManager.cs` 新增：后台检查 / 下载 / 校验 / 安装委托、状态机与日志）、宿主集成（托盘动态更新项与检查 / 自动检查 / 自动安装项、气泡、安装守候进程、设置与日志清理、补发标记修复）、CLI `--check-update`、preload 更新状态桥、页面更新区与样式、版本号与 ProductCode、`smoke.js` 更新检查与隔离、新增 `smoke-update.js`、`perf.js` 基线同步、文档。

### 2. 版本号统一为 2.3.0

| 文件 | 字段 / 位置 | v2.3.0 值 |
| --- | --- | --- |
| `package.json` | `version` | `2.3.0` |
| `native/Program.cs` | `APP_VERSION` | `"2.3.0"` |
| `native/app.manifest` | `assemblyIdentity version` | `2.3.0.0` |
| `installer/Setup/Program.cs` | `AssemblyVersion` / `AssemblyFileVersion` | `2.3.0.0`（`OriginalFilename` 为 `秘境星仪-2.3.0-x64-安装.exe`；向导徽标 `v2.3.0 · x64`；`MsiFileName = "秘境星仪-2.3.0-x64.msi"`、`TempMsiFileName = "MijingXingyi-2.3.0-x64.msi"`；`PrintUsage` 示例文件名同步） |
| `installer/Setup/setup.manifest` | `assemblyIdentity version` | `2.3.0.0` |
| `installer/Product.wxs` | `Product Id` / `Version` / `Description` | `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}` / `2.3.0` / `秘境星仪 2.3.0 安装程序`（`UpgradeCode` 不变） |
| `scripts/build-msi.ps1` | `$productVersion`、SYNOPSIS / DESCRIPTION / 输出路径注释 | `2.3.0`（默认输出 `release\秘境星仪-2.3.0-x64.msi`） |
| `scripts/build-setup.ps1` | `$productVersion`、`-Msi` / `-OutFile` 默认值、SYNOPSIS / DESCRIPTION / 示例 | `2.3.0`（默认 `秘境星仪-2.3.0-x64-安装.exe`） |
| `scripts/build-native.ps1` | 头注释 | 2.3.0 |

### 3. 新增与变更文件

| 文件 | 当前大小（字节） | v2.3.0 变更要点 |
| --- | --- | --- |
| `native/UpdateManager.cs` | 94,330（2,478 行） | 新增：自动更新管理器（设置持久化、后台单线程工作队列与调度、GitHub Releases 检查、semver 比较、URL 白名单与手动重定向、SHA256SUMS 解析、MSI 下载与校验、安装委托、状态机与 `updateStatus` JSON、CLI `--check-update`、测试隔离） |
| `native/HostContext.cs` | 78,675（2,019 行） | 集成 `UpdateManager`（`Initialize()`、页面消息路由 `checkUpdate` / `downloadUpdate` / `installUpdate` / `setUpdateSetting` / `openUpdateNotes`）；`PushUpdateStatus` / `NotifyUpdateStateChanged` / `OnUpdateStateChanged`；托盘动态更新项与「检查更新」「自动检查更新」「自动安装更新」；气泡提示；`BeginInstallUpdate` / `StartInstallerHelper` 安装守候进程；会话锁定 / 解锁转发；`updateStatusSent` 补发标记；去除 attach 成功与 `OnNavigationSucceeded` 中两处 `ResetPageStateFlags()`（见第 10 节） |
| `native/Program.cs` | 11,858（288 行） | `APP_VERSION = "2.3.0"`；`--check-update` 先于 Mutex / UI 处理并调用 `UpdateManager.RunCheckCli(args)`（该入口在提交 216aa8f 落库） |
| `native/web/preload.js` | 25,632（744 行） | 处理 `updateStatus`：写入 `window.__MJ_HOST__.update` 快照并派发 `mj-update-status` 事件（`publishHostState()` 同步 `update` 字段，初始 `null`） |
| `app/index.html` | 160,628（3,381 行） | 控制台更新区 DOM、`renderUpdateStatus` 状态渲染、`initUpdateUi` 交互绑定与初始快照补渲染、状态迁移 toast |
| `app/fx.css` | 24,392 | 更新区（compact / banner / 进度条 `mj-indeterminate` 等）样式 |
| `scripts/smoke-update.js` | 106,021（2,230 行） | 新增：离线 mock 端到端更新测试（子用例 A / B / C，不联网，见第 11 节） |
| `scripts/smoke.js` | 96,199 | 注射 `MIJING_TEST_NO_UPDATE=1` 隔离真实联网；检查键 42 个、必需 41 项（新增 `updateIsolationOk`、`updateUiProbeOk`、`updatePanelLayoutOk`、`updateBrowserHiddenOk`，多出的诊断字段为 `canvasExpectation`） |
| `scripts/perf.js` | 42,808 | 采样注入 `MIJING_TEST_NO_UPDATE=1`；基线注记同步为 v2.3.0「应为 30 文件 2,692,589 字节，exe 516,096 字节」 |
| `scripts/verify-setup.js` | 19,351 | 未改动功能，随包名按 2.3.0 校验（27 项） |
| `installer/Product.wxs`、`installer/Setup/Program.cs`、`installer/Setup/setup.manifest`、`native/app.manifest`、`package.json`、`scripts/build-native.ps1`、`scripts/build-msi.ps1`、`scripts/build-setup.ps1` | — | 版本号与新 ProductCode（见第 2 节） |

### 4. ProductCode / UpgradeCode 与静默安装、升级、卸载实测

- **ProductCode 历史值**：2.3.0 `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`（当前）；2.2.0 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`；2.1.1 `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`；2.1.0 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`；2.0.0 `{D8A282C6-F66F-4BB3-B5D1-7AE97265B017}`。历史值仅用于历史安装包卸载（例如 `msiexec /x {ADCAC6B4-E731-44C3-A425-EF91435FE3D1} /qn`），当前版本请使用 2.3.0 的 ProductCode。
- **升级机制**：`UpgradeCode` 沿用 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`；`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`；`CloseOldAppEarly` 在安装前关闭旧版宿主；per-user 安装到 `%LOCALAPPDATA%\Programs\秘境星仪`。
- **静默升级实测（2026-12-29）**：先静默安装 2.2.0 Setup（`release\秘境星仪-2.2.0-x64-安装.exe /quiet /qn /norestart`，退出码 0），再静默运行 `release\秘境星仪-2.3.0-x64-安装.exe /quiet /qn /norestart`（退出码 0）。结果：旧 2.2.0 产品注册项 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}` 被 MajorUpgrade 清除；新注册项 `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}` 版本为 2.3.0；安装目录 30 个文件，`秘境星仪.exe` 与 `dist` 产物字节一致（SHA256 `86a6424615c2f1475f9389179290f66c6d40594db7b5ae45ee5cfe0f61b1b9b2`）。
- **静默卸载实测**：`msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn /norestart` 退出码 0，安装目录与卸载注册项均无残留；用户数据 `%LOCALAPPDATA%\MijingXingyi\`（`update-setting.txt`、`updates\`、`cursor-setting.txt` 等）保留。

### 5. 自动更新机制（`native/UpdateManager.cs`）

1. **单线程工作队列**：后台线程 `mj-update`（`IsBackground = true`）消费 `Queue<Op>` + `AutoResetEvent wake`，操作类型 `OP_CHECK = 1` / `OP_DOWNLOAD = 2` / `OP_INSTALL = 3`，所有网络与磁盘工作串行执行，UI 线程仅入队（`RequestCheck` / `RequestDownload` / `RequestInstall`）。状态机共 10 种：`disabled`、`idle`、`checking`、`up_to_date`、`available`、`downloading`、`verifying`、`ready`、`error`、`installing`。
2. **初始化与调度**：`HostContext` 启动时 `new UpdateManager(this)` 并 `Initialize()`：`MIJING_TEST_NO_UPDATE=1` → `disabled`；mock 模式缺 `MIJING_UPDATE_DIR` → `disabled`；否则读取设置、准备更新目录、启动工作线程。`autoCheck` 默认开启（`autoCheck=1`）：启动延迟 `DEFAULT_STARTUP_DELAY_MS = 20000 ms` 后首次自动检查，之后每 `DEFAULT_INTERVAL_MS = 86400000 ms`（24 h）；重试延迟 `DEFAULT_RETRY_DELAY_MS = 2000 ms`；限流（`rate_limited`）时下次自动检查延迟取 `min(RateLimitDelayMs, interval)`，下限 `MIN_TIMER_MS = 200 ms`；`autoCheck=false` 时跳过自动排程。`Initialize()` 中建立更新目录失败会置 `state=error`、`errorCode=io`。
3. **检查流程（`RunCheckFlow` / `RunAutoCheck` → `PerformCheck` → `ApplyCheckOutcome`）**：请求 `GET https://api.github.com/repos/ZTxxxx42/mijing-xingyi/releases/latest`（`Accept` 按 GitHub API），解析 tag、prerelease / draft 标记、资产列表；仅接受纯三段数字 tag（`SemverRegex`，拒绝预发布 / build 后缀），与 `APP_VERSION` 严格 semver 比较防降级（同版本或更低 → `up_to_date`）；`prerelease`、draft、带后缀 tag 或 404（无 Release）一律视为 `up_to_date`。结果 `available` 时记录 `version` / `tag` / `notesUrl` / `asset` / `expectedSha` / 候选下载信息，写设置、通知宿主（CLI 模式到此返回），非 CLI 模式随即自动开始 `DoDownload` 下载与校验。`up_to_date` 时清空升级信息并清理旧包（`CleanPackageFiles()`）。
4. **下载与校验（`DoDownload`）**：状态 `downloading` → 校验 MSI URL（`IsAllowedUrl`）→ 下载到 `<asset>.part` → 完成后 `verifying` → `ComputeSha256Hex(partPath)` 与 `SHA256SUMS.txt` 中的 SHA256 比对（大小写不敏感）→ 一致则 `File.Move` 为最终 `.msi`、置 `ready` 并 `AfterReady`。下载尝试最多 2 次：仅 `network` / `timeout` / `http` 在首次失败后按 `retryDelayMs` 重试，其余错误立即失败。SHA 校验不一致时删除 `.part`、`.msi` 与 `SHA256SUMS.txt`，置 `state=error`、`errorCode=sha_mismatch`（中文「安装包校验失败，已取消更新」）。
5. **错误语义**：后台自动检查失败（`ApplyCheckFailure`，`manual=false`）静默处理：清空 `error` / `errorCode`，按事件前状态回到 `ready` / `up_to_date` / `idle`（已有版本信息时保留）。用户主动检查 / 重试下载 / 安装失败（`manual=true`）置 `state=error`、`errorCode` 与中文文案，页面主按钮显示「重试」。错误码与文案见第 9 节。
6. **安装委托（`RequestInstall` → `AfterReady` / `RunInstallFlow` → `TriggerInstall` → `HostContext.BeginInstallUpdate`）**：`RequestInstall()` 在 `ready` 时立即入队 `OP_INSTALL`；在 `available` / `downloading` / `verifying` 时置 `installRequested` 并等待就绪后自动安装。`autoInstall` 默认关闭（`autoInstall=0`）；开启时 `ready` 后自动以 `source=auto` 安装；`SetAutoInstall(true)` 时若已处于 `ready` 立即入队。会话锁定期间若满足安装条件则延后到 `OnSessionUnlocked`（`pendingInstallAfterUnlock`）再安装。安装前再次 `ComputeSha256Hex(msi)` 复验 SHA（不一致则删除 MSI 与 `SHA256SUMS.txt` 并 `sha_mismatch`）；`TriggerInstall` 通过回调投递到 UI 线程 `BeginInstallUpdate`：守卫 `isQuitting || exitShatterPending || installStarted`；mock 模式阻止并记 `[update] install blocked (mock mode)`（`OnInstallBlockedMock()`）；MSI 缺失或启动失败调用 `OnInstallLaunchFailed()`（`state=error`、`errorCode=launch_failed`）。正常路径：`MarkInstalling()`（`state=installing`）→ `CursorManager.Restore("update-install")` → 重启 exe 优先 `%LOCALAPPDATA%\Programs\秘境星仪\秘境星仪.exe`（不存在则用当前 exe）→ `StartInstallerHelper` 以系统 `cmd.exe`（`/d /v:on /s /c`，隐藏窗口、不创建控制台）启动守候脚本：`ping -n 5 127.0.0.1 >nul & start "" /wait "<msiexec>" /i "<msi>" /qn /norestart & echo [%date% %time%] version=<ver> msiexec_exit=!ERRORLEVEL! >>"<install.log>" & ping -n 2 127.0.0.1 >nul & start "" "<restartExe>"`；启动成功后调用 `QuitApp()` 优雅退出，由守候进程在 msiexec 完成后重启应用。
7. **设置与目录**：`%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck=1` / `autoInstall=0` / `lastCheckUtc=...`，UTF-8 无 BOM、LF 换行，写临时文件后 `File.Replace` / 删除重命名原子替换）；更新资产存于 `%LOCALAPPDATA%\MijingXingyi\updates\`（`MijingXingyi-<ver>-x64.msi`、`.part`、`SHA256SUMS.txt`、`install.log`）。`PrepareUpdatesDirOnInit()` 在初始化时创建目录并清理旧 `*.msi`、`*.part`、`SHA256SUMS.txt`；`install.log` 超过 64 KB 时删除重建。
8. **日志**：`[update]` 标签（如 `init version=`、`startup check scheduled delayMs=`、`check ok state=`、`download start file=`、`download complete`、`verified version=`、`ready version=`、`url rejected host=`、`sha256 mismatch expected=`、`installer launched`、`install requested source=user`、`auto-install requested`、`install blocked (mock mode)`）与 `[tray] update item:` / `[tray] balloon:` 托盘日志；`SyncUpdateTray` 对下载进度变化做了日志去重，仅状态或版本变化时记录。

### 6. 宿主 ↔ 页面协议与托盘 / 气泡

宿主 → 页面（`PostToPage`，唯一更新下行消息）：

- `{"type":"updateStatus","state":"...","currentVersion":"2.3.0","version":"...","tag":"...","notesUrl":"...","asset":"...","progress":0,"downloaded":0,"total":0,"error":"...","errorCode":"...","autoCheck":true,"autoInstall":false,"lastCheckUtc":"..."}`：由 `UpdateManager.StatusJson()` 生成；状态变化（`NotifyHost()`）、托盘 `Opening`（`updateStatusSent` 为假时）、页面首次 `state` 到达（`SendHostStateToPage()` 补发）时下发；成功后置 `updateStatusSent = true`。
- preload：收到 `updateStatus` 写入 `hostUpdate` 快照、同步 `window.__MJ_HOST__.update` 并派发 `mj-update-status` 事件（`e.detail` 为状态对象）；`window.__MJ_HOST__` 初始 `update: null`。

页面 → 宿主（`window.chrome.webview.postMessage`，页面 `postUpdate`）：

- `{"type":"checkUpdate"}`：`RequestCheck(true)`（手动检查）。
- `{"type":"downloadUpdate"}`：`RequestDownload()`（仅 `error` / `available` 且已有 `version` 时重新获取 SHA256SUMS 并下载 / 重试）。
- `{"type":"installUpdate"}`：`RequestInstall()`。
- `{"type":"setUpdateSetting","key":"autoCheck"|"autoInstall","value":true|false}`：`SetAutoCheck` / `SetAutoInstall`（其他 key 或非 bool value 忽略）。
- `{"type":"openUpdateNotes"}`：`OpenUpdateNotes()`，宿主取 `CurrentNotesUrl` 经 `IsAllowedUrl(uri, false, false)` 校验后 `Process.Start` 打开（mock 模式跳过并记 `[update] open notes skipped (mock mode)`），页面不接触外部 URL。

托盘菜单（`HostContext.cs` 创建顺序，1276–1340 行）：`开机自启` → `黑曜鎏金系统光标` → 分隔符（`updateSepTop`）→ 动态更新项 `updateActionItem`（初始隐藏）→ `检查更新` → `自动检查更新`（`CheckOnClick=false`）→ `自动安装更新`（`CheckOnClick=false`）→ 分隔符（`updateSepBottom`）→ `重新加载` → 分隔符 → `退出`。`Opening` 时同步 `loginMenuItem.Checked`、`cursorMenuItem.Checked` 并调用 `SyncUpdateTray()`。更新项在 `UpdateManager.Enabled=false` 时整组隐藏；`checking` 时「检查更新」变「正在检查更新…」并禁用、`installing` 时禁用检查与自动设置项；`autoCheckItem.Checked = um.AutoCheck`、`autoInstallItem.Checked = um.AutoInstall`。

- 动态更新项（`SyncUpdateTray()`，文案超 40 字符以 `…` 截断）：`checking` →「正在检查更新…」（禁用）；`available` / `downloading` / `verifying` →「发现新版本 vX（下载中 N%）」（禁用）；`ready` →「发现新版本 vX，点击安装更新」（启用）；`error` 且有版本 →「更新 vX 失败，点击重试」（启用）；`installing` →「正在安装更新…」（禁用）；其余隐藏。点击（`OnUpdateActionMenuClick`）：`ready` → `RequestInstall()`，否则 `RequestCheck(true)`。
- 气泡（`UpdateBalloons()`，标题 `秘境星仪 · 更新`，`ToolTipIcon.Info`）：`available` 且非 `autoInstall` →「发现新版本 vX，正在下载；完成后可点击「立即更新」。」（6 s）；`ready` 且 `autoInstall` →「正在安装 vX 更新，应用将自动重启。」（4 s）；`ready` 非 `autoInstall` 且未预约安装 →「vX 已下载并校验完成，点击托盘图标或在控制台选择「立即更新」即可安装。」（6 s）；同一版本同一状态只弹一次。

### 7. 页面更新区与渲染（`app/index.html`）

- **DOM**（位于控制台面板，宿主模式下才显示，独立浏览器预览保持 `hidden`）：`#update-section`、`#update-compact`、`#update-compact-text`、`#btn-update-check`（「检查更新」）、`#update-banner`、`#update-title`、`#update-version`、`#update-sub`、`#update-progress-wrap`、`#update-progress-fill`、`#btn-update-primary`（「立即更新」/「重试」/「下载中…」/「正在更新…」）、`#btn-update-notes`（「查看」）。
- **`renderUpdateStatus(snapshot)`**：无快照 / 空 `state` / `disabled` → 整区隐藏；`idle` / `up_to_date` / `checking`（compact 态，隐藏横幅与进度）→ `checking` 显示「正在检查更新…」并禁用「检查更新」，否则显示「当前版本 vX」（`up_to_date` 追加「 · 已是最新」）；其余进入 banner 态：
  - `available` / `verifying`：标题「发现新版本 vX」，副标题「发现新版本，准备下载…」/「正在校验安装包…」，主按钮「立即更新」；`progress < 0` 时进度条 `mj-indeterminate`。
  - `downloading`：标题「发现新版本 vX」，副标题「正在下载更新 N%」（无进度时「正在下载更新…」+ `mj-indeterminate`），主按钮「下载中…」禁用。
  - `ready`：标题「更新 vX 已就绪」；副标题 `autoInstall=true` 时「已通过完整性校验，即将自动安装并重启」，否则「已通过完整性校验，点击立即安装，应用将自动重启」；进度条 100%，主按钮「立即更新」。
  - `error`：标题「更新 vX 失败」（无版本时「更新失败」），副标题为 `error` 文案（缺失时「更新失败，请稍后重试」），隐藏进度条，主按钮「重试」。
  - `installing`：标题「正在安装更新 vX…」，副标题「应用即将自动重启」，主按钮「正在更新…」禁用，隐藏「查看」按钮与进度条。
  - 「查看」按钮始终可见，`notesUrl` 为空时禁用。
- **toast**：进入 `ready`（此前非 `ready`）→「更新 vX 已就绪」；进入 `installing` →「正在安装更新，即将重启…」；`up_to_date` 且本次为手动检查 →「已是最新版本」。首次渲染（无 `lastState`）不弹。
- **`initUpdateUi()`**：非宿主模式直接返回；`#btn-update-check` → `manualCheck=true` + `checkUpdate`；`#btn-update-primary`：`error` 且有版本 → `downloadUpdate`，`error` 无版本或 `idle` / `up_to_date` → `manualCheck=true` + `checkUpdate`，`available` / `verifying` / `downloading` / `ready` → `installUpdate`；`#btn-update-notes` → `openUpdateNotes`；监听 `mj-update-status`，并用 `window.__MJ_HOST__.update` 初始快照补渲染一次（防止宿主早于页面脚本下发）。

### 8. `--check-update` CLI 契约与测试隔离环境变量

- **入口**：`native/Program.cs` 在单实例 Mutex 与 UI 初始化之前判断 `--check-update`，调用 `UpdateManager.RunCheckCli(args)`；不建窗口 / 托盘、不抢 Mutex、不写设置（`cliMode` 下 `SaveSettings()` 直接返回）、不下载资产、不写 `host.log`。
- **输出**：stdout 单行 JSON，字段顺序固定为 `ok`、`state`、`currentVersion`、`version`、`tag`、`asset`、`notesUrl`、`errorCode`、`error`、`sumsOk`、`sha256`；非 ASCII 字符转义为 `\uXXXX`。成功语义：`state` 为 `disabled`（`MIJING_TEST_NO_UPDATE=1`）、`up_to_date`、`available`（`ok=true`，`sumsOk=true`，`sha256` 为 SUMS 中对应 MSI 的哈希）；失败语义：`state="error"`、`ok=false`、`errorCode` 与中文 `error`（`cancelled` 时 `error` 为空串；未捕获异常输出 `errorCode="internal"`、`error` 为异常类型名）。退出码：成功 0；mock 缺目录（`config`）、`cancelled`、`error`（含 `internal`）为 1。CLI 检查预算 `CLI_BUDGET_MS = 18000 ms`，冒烟脚本据此限制子进程时长。
- **测试隔离环境变量**：

| 变量 | 作用 |
| --- | --- |
| `MIJING_TEST_NO_UPDATE=1` | 完全禁用更新器：`state=disabled`，不联网、不排程、不写设置；日志 `[update] disabled (MIJING_TEST_NO_UPDATE=1)` |
| `MIJING_UPDATE_API` | mock API 基址（仅允许回环 `127.0.0.1` / `::1` / `localhost`）；设置后进入 mock 模式，日志 `[update] mock mode api=... dir=<...> installBlocked=true` |
| `MIJING_UPDATE_DIR` | mock 模式下的数据根目录（设置、更新包、`install.log` 均写入此处）；mock 模式但缺此变量时 `state=disabled`，日志 `[update] mock mode requires MIJING_UPDATE_DIR`（CLI 输出 `errorCode=config`，退出码 1） |
| `MIJING_UPDATE_STARTUP_DELAY_MS` | 启动后首次自动检查延迟（默认 20000，下限 200） |
| `MIJING_UPDATE_INTERVAL_MS` | 自动检查周期（默认 86400000，下限 200） |
| `MIJING_UPDATE_RETRY_DELAY_MS` | 下载重试延迟（默认 2000，下限 0） |
| `MIJING_TEST_NO_SYSTEM_CURSOR=1` | 既有：测试期间不触碰真实系统光标（见 v2.2.0 第 4 节） |

mock 模式下不启动安装程序、不打开浏览器（`[update] install blocked (mock mode)`、`[update] open notes skipped (mock mode)`），仅用于自动化测试，正常使用无需设置。

### 9. 安全策略、校验与错误处理

- **传输与域名白名单**：所有请求仅允许 `http` / `https`、拒绝带 `UserInfo` 的 URL；常规模式要求 `https` 且默认端口，API 仅允许 `api.github.com`，资产与发布页仅允许 `github.com`、`objects.githubusercontent.com`、`release-assets.githubusercontent.com`；mock 模式允许回环地址（`127.0.0.1` / `::1` / `localhost`）；手动处理重定向，每次跳转后重新校验，最多 `MAX_REDIRECTS = 4` 次。
- **体积与超时上限**：MSI ≤ `MAX_MSI_BYTES = 64 MiB`；`SHA256SUMS.txt` ≤ `MAX_SUMS_BYTES = 64 KB`；Releases API 响应 ≤ `MAX_API_BYTES = 2 MB`；API 超时 `API_TIMEOUT_MS = 15000`；下载头 / 读超时各 `20000 ms`；下载总超时 `DOWNLOAD_TOTAL_TIMEOUT_MS = 5 分钟`；CLI 预算 18 s。资产声明大小与返回 `Content-Length` / 实际字节不一致 → `size_mismatch`。
- **版本与资产匹配**：仅接受纯三段 semver tag（`v` / `V` 前缀可去）；`prerelease: true`、draft、带预发布 / build 后缀 tag 或 404 → `up_to_date`；仅接受 `MijingXingyi-<version>-x64.msi` 与 `SHA256SUMS.txt` 两项资产，缺失 → `asset_missing`；`SHA256SUMS.txt` 解析出哈希必须为 64 位十六进制（`Hex64Regex`），缺失或无效 → `sha_missing`；先校验大小再校验 SHA256。
- **错误码与中文文案**（`UpdateManager.ErrorTextFor`）：

| errorCode | 典型触发 | 中文文案 |
| --- | --- | --- |
| `network` | 连接 / DNS / TLS 失败 | 无法连接更新服务器 |
| `timeout` | 检查或下载超时 | 检查更新超时 |
| `http` | 非 2xx 响应（5xx 等） | 更新服务器响应异常 |
| `rate_limited` | GitHub API 限流（403 / 429 等） | 更新服务繁忙，请稍后再试 |
| `parse` | JSON / 版本信息解析失败 | 更新信息解析失败 |
| `asset_missing` | 未找到 `MijingXingyi-<ver>-x64.msi` 或 `SHA256SUMS.txt` | 未找到适用于本机的更新安装包 |
| `url_not_allowed` | URL 不在白名单 / 非 https / 重定向越界 | 更新源不受信任，已取消 |
| `sha_missing` | `SHA256SUMS.txt` 中缺少或无效的哈希条目 | 校验文件无效，已取消更新 |
| `size_mismatch` | 声明大小与实际下载大小不符 | 安装包大小异常，已取消更新 |
| `sha_mismatch` | 下载后或安装前 SHA256 复验失败 | 安装包校验失败，已取消更新 |
| `io` | 创建目录 / 写文件 / 读文件失败 | 无法保存更新文件 |
| `launch_failed` | `cmd.exe` 守候进程启动失败 | 无法启动安装程序 |
| `cancelled` | 仅 CLI 预算耗尽 / 取消 | （CLI `error` 为空串；页面兜底「更新失败」） |

  其他未列出错误码（及页面展示时的空文案）归为「更新失败」。后台自动失败静默、用户主动失败显示错误与「重试」，见第 5 节第 5 条。

### 10. 补发标记修复（`native/HostContext.cs`）

- `ResetPageStateFlags()` 重置三个补发标记：`cursorSettingSent`、`fullscreenSent`、`updateStatusSent`；`SendHostStateToPage()` 在页面 `state` 到达时对未发送项补发；`PushUpdateStatus()` 发送成功置 `updateStatusSent = true`。
- 保留的重置时机（5 处）：`CreateWallpaperWindow()`（543 行）、`DestroyWallpaperWindow()`（769 行）、`OnNavigationStarted()`（897 行，导航开始 / 刷新 / 重建）、会话解锁恢复后（1269 行）、`ReloadCurrent()`（1398 行）。
- 修复内容：去除「attach 成功」处（约 675 行）与 `OnNavigationSucceeded()` 中（约 904 行）的 `ResetPageStateFlags()`。原逻辑下，新文档 preload 的首次 `state` 可能早于 attach 完成 / 导航完成事件到达并已完成下发，随后再次重置标记，导致下一次 `state`（如控制台自动隐藏）重复下发 `cursorSetting` / `fullscreenApp`，出现全屏暂停（`html.mj-fullscreen-app` 被移除）与光标状态抖动、`mj-cursor-setting` / `mj-fullscreen-state` 事件重复派发。修复后补发标记仅在导航开始 / 重建 / 重建窗口 / 解锁 / reload 时重置。

### 11. 构建与核验（v2.3.0，2026-12-29 实测）

1. `node scripts/gen-cursors.js --check` → `CHECK_OK`（退出码 0）。
2. `scripts\build-native.ps1` → 清空重建 `dist\秘境星仪\`，输出 30 个文件、2,692,589 字节，宿主 exe 516,096 字节，3 个 WebView2 SDK DLL 共 947,280 字节，打印 `BUILD_OK`。
3. `scripts\build-msi.ps1 -SkipNative` → `release\秘境星仪-2.3.0-x64.msi`（1,576,960 字节，约 1.50 MB，SHA256 `d265c65ad518802424ecd5bb9ca001c06226d0a5446ee0c4bc389cd07a5f3f02`）。
4. `scripts\build-setup.ps1` → `release\秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节，约 1.67 MB，SHA256 `72a9c416117dc5287fb45c6f4e5660f56ed3b411c3a13ff3b5346734b34b1dae`，徽标 `v2.3.0 · x64`，内嵌同一份 MSI，按 `MijingXingyi-2.3.0-x64.msi` 校验，内嵌 MSI 与独立 MSI 一致）。
5. `node scripts/verify-setup.js` → 27 项检查全部通过，输出 `SETUP_VERIFY_OK`。
6. `node scripts/smoke.js` → 42 个检查键、41 项必需，实测输出 `SMOKE_OK`；新增 4 项必需更新检查 `updateIsolationOk`、`updateUiProbeOk`、`updatePanelLayoutOk`、`updateBrowserHiddenOk`；多出的 1 个诊断字段为 `canvasExpectation`；启动宿主时默认注入 `MIJING_TEST_NO_UPDATE=1` 隔离真实联网。
7. `node scripts/smoke-update.js` → 输出 `UPDATE_SMOKE_OK`（失败为 `UPDATE_SMOKE_FAILED`，stdout 附精简 JSON 报告）；离线安全：mock HTTP 服务仅监听 `127.0.0.1:0`，临时目录 `os.tmpdir()\mijing-update-smoke-<pid>` 作为 `MIJING_UPDATE_DIR`（`--keep-tmp` 保留），默认 exe `dist\秘境星仪\秘境星仪.exe`、默认 CDP 端口 9344，当前版本由 `native/Program.cs` 的 `APP_VERSION` 动态读取；子用例：
   - A：`--check-update` CLI 契约（A0–A18，含 mock 采用探测、离线门控、版本 / 资产 / SUMS / URL 白名单 / 限流 / 5xx 重试 / 404 / tag 规则）。
   - B：in-host mock 端到端（CDP 驱动 dist 产物：启动 → 下载 → 校验 → ready → DOM → notes / primary 拦截 → 设置持久化 → 周期调度 → autoInstall 自动安装拦截 → SHA 失败拒绝与重试（含合法回环重定向）→ SUMS 缺失 → 恶意重定向 → 资产缺失 → 旧包清理 → 日志守卫）。
   - C：非回环 / 恶意 `MIJING_UPDATE_API` 拒绝（C0–C2，CLI 零外联）。
   注意：`smoke.js` 与 `smoke-update.js` 均经 CDP 驱动 dist 产物，不要并发执行（宿主单实例 Mutex）。
8. `node scripts/perf.js` → 约 60 s，实测输出 `PERF_OK` 并写入 `release\perf-native.txt`；基线注记已同步为 v2.3.0 的 30 文件 2,692,589 字节 / exe 516,096 字节；采样注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 与 `MIJING_TEST_NO_UPDATE=1`。
9. 静默安装 / 升级 / 卸载实测见第 4 节；`release\stage-2.3.0\` 含 `MijingXingyi-2.3.0-x64-Setup.exe`（1,754,112 字节）、`MijingXingyi-2.3.0-x64.msi`（1,576,960 字节）、`SHA256SUMS.txt`（192 字节，小写哈希、两空格分隔、Setup 在前 MSI 在后）、`notes-v2.3.0.md`（5,611 字节）。

### 12. 性能实测（v2.3.0，2026-12-29）

环境：Windows 11 x64（10.0.26300），20 逻辑核，WebView2 Runtime 159.0.0.0，Node v26.12.1，屏幕 1920×1200（CSS 1536×960 @ DPR 1.25）；来源 `release/perf-native.txt`。

| 指标 | v2.3.0（2026-12-29） | 旧版 Electron 1.3.1（对比参考） |
| --- | --- | --- |
| 冷启动 spawn→target | 504 / 416 / 408 ms（n=3） | — |
| 冷启动 spawn→页面就绪 | 1092 / 949 / 966 ms（平均约 1.00 s） | 1848 ms |
| 空闲宿主内存 | 约 48.8 MiB（51,220,480 字节） | — |
| 空闲进程树内存 | 7 个进程约 1,108.2 MiB（1,162,039,296 字节） | 4 个进程约 1,198.0 MiB（1,256,173,568 字节） |
| 稳态空闲 CPU（单核口径） | 约 32.86%（宿主 0.45% + WebView2 子进程 32.41%） | 118.82% |
| 渲染帧率（rAF 口径） | 约 55.26 fps | 94.33 fps |
| 构建产物 | `dist\秘境星仪\` 30 文件 2,692,589 字节；exe 516,096 字节；3 个 WebView2 SDK DLL 共 947,280 字节 | — |

注：渲染主循环与特效路径未改动，与 v2.2.0 实测（空闲 CPU 33.93%、54.99 fps、宿主 47.3 MiB、进程树 1110.8 MiB、冷启动就绪平均 954.3 ms）基本持平；差异主要来自整机负载波动。采样时注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 与 `MIJING_TEST_NO_UPDATE=1`。

### 13. 已知限制与待办

- 发布产物（MSI 与 Setup）未做代码签名，Windows SmartScreen 可能对首次下载的安装包提示「未知发布者」。
- 更新资产命名必须严格为 `MijingXingyi-<version>-x64.msi` 与 `SHA256SUMS.txt`，GitHub Release 的 tag 必须为纯三段 semver（如 `v2.3.0`）；预发布 / 带后缀 tag 或 draft 会被视为「已是最新」，暂无预发布通道。
- GitHub API 匿名访问存在限流；后台自动检查失败静默，需要用户手动「检查更新」查看结果。
- 自动化测试为避免外联默认以 `MIJING_TEST_NO_UPDATE=1` 隔离真实联网；更新完整链路由离线 mock 的 `smoke-update.js` 覆盖，真实 GitHub Releases 的网络环境（代理、限流、慢速）未纳入自动化。
- 静默升级（2.2.0 → 2.3.0）与静默卸载已实测通过（退出码 0、无残留）；「由更新器自动安装并重启」的完整人工回归（交互环境下的下载 → 校验 → 安装 → 重启 → 版本核对）与多用户 / 多显示器场景待补测。
- 性能数值随整机负载波动。

### 14. 文档同步

- `README.md`：已同步到 v2.3.0（顶部状态与下载表、功能特性、使用说明与更新区、性能实测（2.3.0 与 Electron 1.3.1 对比，2.2.0 保留为历史对照）、原生宿主模块、页面与资源、安装器与校验、从源码构建、测试命令、目录结构、常见问题（更新设置与日志位置）、版本历史（`2.3.0（当前已发布版本，自动更新与更新提示）`；2.2.0 / 2.1.1 / 2.1.0 标为历史版本））。
- `docs/native-refactor-spec.md`：本文件顶部状态 / 交付物 / 构建顺序 / 新特性索引、目录与产物契约、托盘与日志说明、历史引用与本节。

## 协作与提交

- 主 agent 负责最终集成、审查、提交与推送。
- 各 agent 只改自己负责的目录/文件，避免冲突；交接以本文件与落盘产物为准。
