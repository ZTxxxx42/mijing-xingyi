# 秘境星仪 · 3D 动态桌面壁纸

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（Three.js 单页应用）离线化，并封装为 Windows x64 原生桌面应用与 MSI 安装包。启动后以**桌面壁纸模式**运行：铺满主屏、位于桌面图标下方、不占任务栏、不进 Alt-Tab，类似 Wallpaper Engine。

v2.0.0 起，应用已从 Electron 全面重构为**极小的 C# 原生宿主（.NET Framework 4.8）+ 系统 WebView2 运行时**：安装包约 1.42 MB，不再随包分发整套 Chromium/Node.js，也不需要 Node.js 或 Visual Studio 才能构建。

- 仓库：<https://github.com/ZTxxxx42/mijing-xingyi>
- 发布页：<https://github.com/ZTxxxx42/mijing-xingyi/releases>

## 效果截图

页面与控制台视觉与 1.x 一致（同一套 Three.js 页面），以下为仓库存档截图：

![控制台浮现](docs/screenshots/console-preview.png)

- `docs/screenshots/console-preview.png`：右下角控制台浮现
- `docs/screenshots/drag-before.png` / `drag-after.png`：拖拽旋转前后
- `docs/screenshots/wheel-in.png` / `wheel-out.png`：滚轮放大 / 缩小

## 功能特性

- **桌面壁纸层**：窗口挂载在桌面图标之下、系统壁纸之上，桌面图标可正常点击、双击、右键；不占任务栏、不进 Alt-Tab。
- **展示与交互合一**：
  - 桌面空白处按住左键拖动：旋转球体与环，切换观察角度；
  - 桌面空白处滚动滚轮：向上放大、向下缩小；
  - 屏幕右下角「秘境星仪控制台」：启动后显示约 4 秒自动淡出，鼠标移到右下角缓慢浮现，移开约 1.8 秒淡出；面板提供 4 套主题、圆环数量、旋转速度、辉光强度、星云与星尘浓度、神秘能量强度，以及暂停 / 复位 / 全屏 / 导出。
- **系统托盘**：单击或右键弹出菜单——开机自启（默认关闭，按注册表实际状态回显）、重新加载、退出。
- **单实例**：重复启动时不会开第二个进程，已有实例弹出托盘气泡提示。
- **稳定的桌面生命周期**：每 4 秒自检壁纸层挂载状态并自动重挂载；锁屏时暂停输入与渲染，解锁后恢复；显示设置变化（分辨率、缩放等）自动重挂载并更新页面尺寸。
- **完全离线**：Three.js、Tailwind 样式、Inter 字体均为本地资源，运行时无需联网（WebView2 运行时本身由系统提供）。

## 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11 x64 |
| 运行时 | Microsoft Edge WebView2 Runtime（Windows 11 与绝大多数 Windows 10 已自带；缺失时启动会弹窗提示并可直接打开官方下载页） |
| .NET Framework | 4.8（Windows 10 1903+ 与 Windows 11 自带） |
| 显示 | 仅铺设主显示器；不支持多屏同时铺设 |

> 如系统缺少 WebView2 Runtime，可手动安装：<https://developer.microsoft.com/microsoft-edge/webview2/>（选择 Evergreen Bootstrapper）。

## 下载与安装

### 安装包

- 文件：`release/秘境星仪-2.0.0-x64.msi`
- 大小：**1,490,944 字节（约 1.42 MB）**（旧版 Electron v1.3.1 为 112,058,368 字节，约 106.9 MB）
- SHA256（本次构建）：`ED5C70A6845DA46A3CC48BCFA7D652F2B16B6B1D9556DD572C35540C121BCAD4`

> 每次重新打包时 MSI 的 PackageCode 会重新生成，文件哈希随之变化；正式下载请以 [Releases 页面](https://github.com/ZTxxxx42/mijing-xingyi/releases) 公布的校验值为准。

### 安装步骤

1. 双击 MSI 运行安装向导（简体中文界面）。
2. 安装范围固定为**当前用户**（`perUser`），无需管理员权限，默认安装到 `%LOCALAPPDATA%\Programs\秘境星仪`。
3. 安装过程会自动创建桌面快捷方式与开始菜单快捷方式「秘境星仪」。
4. 完成页提供「立即启动 秘境星仪」复选框（默认勾选）；即使不勾选，也可随时从桌面或开始菜单启动。
5. 卸载：Windows「设置 → 应用 → 已安装的应用 → 秘境星仪」→ 卸载。

安装包**未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」即可。

### 从 v1.x（Electron 版）升级

- 2.0.0 沿用旧版的 `UpgradeCode`（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），直接运行新版 MSI 即可自动升级：安装程序会自动关闭正在运行的「秘境星仪.exe」（先礼貌关闭，必要时强制结束），随后由 MajorUpgrade 自动卸载旧版 Electron 1.x，再安装 2.0.0。
- **开机自启保留**：升级触发旧版卸载时不会删除 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的「秘境星仪」值；新版首次启动会把该值刷新为新版 exe 路径。因此之前在 1.x 中开启的开机自启会继续生效。
- **用户数据保留**：页面用户数据目录 `%LOCALAPPDATA%\MijingXingyi\WebView2` 与日志 `%LOCALAPPDATA%\MijingXingyi\host.log` 在升级与卸载时都不会被删除。
- 纯卸载（非升级）时会清理安装目录、桌面/开始菜单快捷方式、`HKCU\Software\MijingXingyi` 以及 `HKCU Run` 中的开机自启值。

### 卸载后彻底清理（可选）

在设置中卸载后，如需连同页面缓存与日志一起清理，先退出「秘境星仪」，再手动删除整个目录：

```text
%LOCALAPPDATA%\MijingXingyi
```

## 使用说明

启动后直接成为桌面壁纸，桌面图标与右键菜单不受影响；系统托盘有「秘境星仪」图标作为控制入口。

| 操作 | 作用 |
| --- | --- |
| 启动后 | 屏幕右下角出现「秘境星仪控制台」，约 4 秒后自动淡出 |
| 鼠标移到屏幕右下角 | 控制台缓慢浮现；移开约 1.8 秒后淡出；在面板上操作时保持显示 |
| 桌面空白处按住左键拖动 | 旋转球体与环，切换观察角度（桌面会同时出现系统原生拖拽选框） |
| 桌面空白处滚动滚轮 | 向上滚放大、向下滚缩小（一格滚轮对应 120 deltaY） |
| 桌面图标 | 照常使用；图标始终位于壁纸之上，可点击/双击打开、右键弹出系统菜单 |
| 托盘单击 / 右键 | 弹出菜单：开机自启、重新加载、退出 |

补充说明：

- **输入范围**：拖拽与滚轮仅作用于桌面壁纸层——在任务栏、其他应用窗口或控制台面板上滚动不会缩放画面；拖拽旋转进行中不转发滚轮；轻点（位移未超过 3 px 阈值的单击）会被忽略，不触发页面交互。
- **控制台**：面板与右下角圆形小按钮都保留；鼠标进入热区（面板/按钮外扩 48 px，并裁剪到工作区内）时浮现，距屏幕边缘 16 px 定位。
- **开机自启**：默认关闭。开启后写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名「秘境星仪」，值为带引号的 exe 完整路径。
- **单实例**：再次启动 exe 时，第二个进程立即退出，已有实例弹出托盘气泡「已在桌面壁纸层运行。将鼠标移到屏幕右下角可显示控制台。」。
- **锁屏与显示变化**：锁屏时暂停输入轮询与 WebView 渲染，解锁后恢复并自检挂载；分辨率/缩放变化时更新窗口边界、重新挂载并向页面发送新的环境尺寸。
- **退出**：托盘菜单 → 退出，进程彻底结束，桌面恢复原壁纸。
- **日志**：`%LOCALAPPDATA%\MijingXingyi\host.log`，记录启动、WebView2 版本、挂载拓扑、重建原因、输入/CDP 异常与退出；超过 512 KB 时截断重写。

## 架构说明

### 从 Electron 到原生宿主

| 维度 | v1.x（Electron 1.3.1） | v2.0.0（原生宿主） |
| --- | --- | --- |
| MSI 体积 | 112,058,368 字节（约 106.9 MB） | 1,490,944 字节（约 1.42 MB，约为旧版的 1/75） |
| 渲染引擎 | 随包分发完整 Electron（Chromium + Node.js） | 系统共享的 Microsoft Edge WebView2 Runtime |
| 宿主进程 | Electron 主进程 + 渲染/GPU/工具进程（内置 Chromium） | 单个 WinForms 宿主（`秘境星仪.exe`，387,072 字节）+ 系统 WebView2 运行时进程组（页面仍运行在 Chromium 内核中） |
| 运行依赖 | 仅 Windows 10/11 x64 | Windows 10/11 x64 + WebView2 Runtime（Win11/多数 Win10 自带）+ .NET Framework 4.8（自带） |
| 桌面层交互 | koffi 调 Win32 + uiohook 全局滚轮 + `sendInputEvent` | 直接 P/Invoke Win32 + `WH_MOUSE_LL` 全局滚轮 + CDP `Input.dispatchMouseEvent` |

> 宿主自身不含浏览器内核：exe（387,072 字节）加上 3 个 WebView2 SDK DLL（共 947,280 字节）仅约 1.3 MB；页面运行在系统共享的 WebView2 运行时中。`dist\秘境星仪\` 构建产物共 28 个文件、2,370,558 字节（2.26 MB）。

### 性能实测（2.0.0 对比旧版 Electron）

以下为 `node scripts/perf.js` 于 2026-12-28 在本机（Windows 11 build 26300 x64、20 逻辑核心、WebView2 Runtime 159.0.0.0、屏幕 CSS 1536×960 @ DPR 1.25 即物理约 1920×1200、Node v26.12.1）对 `dist\秘境星仪\秘境星仪.exe` 与仓库遗留的旧版 `release\win-unpacked\秘境星仪.exe` 的实测结果，原始报告见 `release\perf-native.txt`（构建产物，不入库）：

| 指标 | v2.0.0 原生宿主 | 旧版 Electron 1.3.1 | 说明 |
| --- | --- | --- | --- |
| 冷启动 spawn → 页面就绪 | 平均 936 ms（923–943 ms，3 次） | 1875 ms | 就绪指 canvas / WebGL / 控制台均已可用；就绪后下一帧平均 947 ms |
| 空闲稳态内存（页面就绪静置 6 s） | 宿主 WorkingSet 47.7 MiB；子进程合计 1071.7 MiB；进程树总计 1119.4 MiB（Private 883.0 MiB） | 宿主 149.3 MiB；子进程合计 1058.1 MiB；进程树总计 1207.4 MiB（Private 1056.9 MiB） | 高负载 WebGL 页面本身占用为主，WebView2 子进程内存与旧版内置 Chromium 相近；宿主自身明显更小 |
| 空闲 CPU（约 10 s 窗口） | 合计单核 90.56%（宿主 1.49% + 子进程 89.07%） | 合计单核 129.93%（宿主 4.02% + 子进程 125.91%） | 100% = 占满 1 个逻辑核心 |
| 页面 rAF 帧率（约 3 s） | 105.75 fps（318 帧） | 88.68 fps（267 帧） | 受屏幕刷新率与页面渲染影响 |

> 说明：本次采样未执行 MSI 安装/卸载，直接运行现有 `dist` 产物；`release\win-unpacked` 为旧版 Electron 打包产物，仅作对照。内存与帧率受显卡、驱动、屏幕刷新率影响较大，以上仅代表该测试机结果。换用 WebView2 的主要收益是安装包与磁盘体积（MSI 约 1.42 MB 对约 106.9 MB）、冷启动就绪更快与空闲 CPU 更低，而非页面内存的大幅下降。

### 原生宿主模块（`native/`）

- `Program.cs`：入口。初始化日志 → 系统 DPI 感知 → 命名 Mutex 单实例（第二实例经命名事件通知已有实例）→ 检查 WebView2 Runtime（缺失时弹窗并可打开官方下载页）→ 进入消息循环。
- `HostContext.cs`：控制器。托盘图标与菜单、开机自启注册表读写与路径同步（`SyncLoginItemPath`）、单实例激活气泡、显示设置变化（`DisplaySettingsChanged`）与锁屏会话事件（`SessionSwitch`）、窗口重建调度与退出清理。
- `WallpaperForm.cs`：`FormBorderStyle.None` 的无边框窗体 + WebView2 控件；创建 `%LOCALAPPDATA%\MijingXingyi\WebView2` 用户数据目录，设置浏览器参数、禁用右键菜单/状态栏/缩放/浏览器快捷键、自动拒绝权限请求、导航白名单（仅 `https://app.local/`），并通过虚拟主机映射将 `app.local` 指向 `app\` 目录；启动前将 `window.__XG_ENV__` 与控制台 preload 注入为文档创建脚本。保留 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 环境变量透传，供冒烟测试注入 CDP 调试端口。
- `WallpaperHost.cs`：桌面壁纸层挂载。探测 raised / classic 桌面拓扑，`SetParent` 到 `Progman`（或经典拓扑的 `WorkerW`）并按 z 序插到 `SHELLDLL_DefView` 之下，每 4 秒校验父窗口、样式、矩形与可见性，失效自动重挂载或重建。
- `InputForwarder.cs`：输入转发。60 Hz 轮询光标与左键，`WindowFromPoint` + `GetAncestor` 判定桌面层，维护 idle/pending/drag/panel 状态机，经 CDP `Input.dispatchMouseEvent` 注入拖拽与滚轮事件。
- `WheelHook.cs`：独立线程的 `WH_MOUSE_LL` 低级鼠标钩子，采集全局滚轮增量并交给输入转发器过滤。
- `NativeMethods.cs` / `Log.cs` / `app.manifest`：Win32 P/Invoke 声明、日志、系统级 DPI 感知清单。
- `web/preload.js`：注入页面的控制台状态机（固定定位、热区计算、自动淡隐/悬停浮现、折叠交互），通过 `window.chrome.webview` 与宿主交换 `state` / `hover` / `shown` / `env` 消息。

### 安装包（`installer/`）

- `Product.wxs`：WiX 3.14 定义。`InstallScope="perUser"`、安装目录 `[LocalAppDataFolder]Programs\秘境星仪`、中文 UI（`WixUI_InstallDir`，2052/936 代码页）、完成页「立即启动」、ARP 图标与信息。
- `shortcuts.xsl`：heat 转换，注入桌面与开始菜单快捷方式，并为子目录补充卸载时的空目录清理。
- `wix/WixUI_zh-CN.wxl`、`wix/WixUI_en-us.wxl`：WiX UI 本地化文件（随仓库提交，缺失时构建脚本会尝试从 WiX 源码仓库下载）。
- 安装前关闭旧进程：`util:CloseApplication` + 早于 `InstallValidate` 执行的内联 JScript 动作 `CloseOldAppEarly`（确保在 MajorUpgrade 卸载旧版之前释放文件）；纯卸载时由 `RemoveRunValueOnUninstall` 清理开机自启值。

## 前端资源优化

页面逻辑未改动，仅对静态资源做离线化与压缩：

| 资源 | 优化前 | 优化后 | 说明 |
| --- | --- | --- | --- |
| Tailwind CSS | `vendor/tailwindcss.js`（407,279 字节 Play CDN 运行时） | `vendor/tailwind.css`（14,326 字节） | 预编译静态样式，只包含页面实际用到的类；不再在浏览器端实时生成样式，也没有生产环境警告 |
| Three.js | `three.module.js` 1,304,820 字节 | 684,131 字节（约 −48%） | esbuild 压缩为单文件 ES module |
| Three.js addons | 62,381 字节 | 38,706 字节（约 −38%） | esbuild 压缩（OrbitControls、后处理与着色器） |
| 页面主体 | `index.html` 约 120 KB | 59,142 字节（约 59 KB） | 内联 CSS/JS 压缩，减少请求数 |
| `app/` 合计 | 2,121,822 字节 | 1,025,375 字节（约 1.0 MB） | 不含构建时复制的 `favicon.ico` |

- 字体仍为 Inter 拉丁子集（`app/vendor/fonts/` 下 7 个 woff2 + `inter.css`），中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。
- `assets/icon.ico`（141,957 字节）用于 exe、快捷方式与卸载面板图标；`assets/favicon.ico`（10,831 字节，16/24/32/48 四档）仅作为页面 favicon，构建时复制到 `dist\秘境星仪\app\favicon.ico`。
- 原始 Gemini 导出文件保留在 `docs/original-gemini-export.html` 供对照。

## 从源码构建

### 前置条件

- Windows 10/11 x64。
- 系统自带的 .NET Framework 4.8 编译器：`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（源码使用 C# 5 语法）。**不需要 Node.js、Visual Studio 或 Electron。**
- PowerShell 7（`pwsh`）用于打包 MSI（`scripts/build-msi.ps1` 声明 `#requires -Version 7.0`）；`scripts/build-native.ps1` 兼容 PowerShell 5.1+ 与 PowerShell 7。
- 首次构建需联网：`build-native.ps1` 会自动下载 WebView2 SDK 1.0.4443.33 到 `.cache\webview2\`；`build-msi.ps1` 会自动下载 WiX 3.14.1（含 `WixUtilExtension.dll`）到 `.cache\wix314\`。
- 仅冒烟测试与性能采样需要 Node.js 22+（使用内置 `fetch` 与全局 `WebSocket`，零外部依赖；`package.json` 中不再有任何 npm 依赖）；重新生成图标需要 Python 3 + Pillow。

构建前请先从托盘退出正在运行的「秘境星仪」，否则 `dist\秘境星仪\` 下的 exe/DLL 被占用无法覆盖，`build-native.ps1` 会检测并报错。

### 构建命令

```powershell
# 1) 编译原生宿主并暂存产物到 dist\秘境星仪\（exe + 3 个 DLL + app\）
pwsh -NoProfile -File scripts/build-native.ps1

# 2) 打包 MSI（内部会调用 build-native.ps1，再执行 heat / candle / light）
pwsh -NoProfile -File scripts/build-msi.ps1

# 3) 冒烟测试（Node 22+）：启动 dist\秘境星仪\秘境星仪.exe，经 CDP 校验页面加载、画布/WebGL、控制台、favicon 与截图
node scripts/smoke.js
node scripts/smoke.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333   # 可选：覆盖 exe 路径 / CDP 端口

# 4) 可选：性能采样（Node 22+，约 57 秒；输出 release\perf-native.txt）
node scripts/perf.js
node scripts/perf.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333 --runs 3   # 可选：覆盖 exe 路径 / CDP 端口 / 采样次数（1–10，默认 3）

# 5) 可选：重新生成应用图标（输出 assets\icon.ico 与 build\icon.png）
python scripts/gen-icon.py
```

冒烟测试成功输出 `SMOKE_OK`、失败输出 `SMOKE_FAILED`（exit 0 / 1），截图固定保存到 `release\smoke-preview-native.png`。脚本运行前若检测到已有「秘境星仪」宿主或本次用户数据目录关联的 `msedgewebview2` 残留会报错退出（exit 1），不会结束其他进程；结束时只清理本次启动的进程树，并校验无残留。性能采样成功输出 `PERF_OK`、失败输出 `PERF_FAILED`，报告写入 `release\perf-native.txt`（冷启动、空闲内存/CPU、rAF 帧率、产物大小；若存在 `release\win-unpacked` 会附带旧版 Electron 对照）。

也可以使用 `package.json` 中的脚本别名（需已安装 Node.js 22+ / npm）：`npm run build:native`、`npm run build:msi`、`npm run smoke`、`npm run perf`、`npm run icon`。

`build-msi.ps1` 支持两个参数：

- `-SkipNative`：跳过 `build-native.ps1`，直接打包现有的 `dist\秘境星仪\`。
- `-SourceDir <目录>`：直接指定待打包目录（不调用原生构建）。

### 产物位置

- 原生宿主暂存目录：`dist\秘境星仪\`
  - `秘境星仪.exe`、`Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`
  - `app\`（`app/` 的完整副本 + `favicon.ico`）
- 安装包：`release\秘境星仪-2.0.0-x64.msi`（脚本会打印大小与 SHA256；每次重新打包哈希可能变化）
- 冒烟测试截图：`release\smoke-preview-native.png`
- 性能采样报告：`release\perf-native.txt`（由 `scripts/perf.js` 生成；含旧版对照时需存在 `release\win-unpacked\`）

## 目录结构

```text
app/                          Three.js 壁纸页面（离线化、压缩后的静态资源）
  index.html                  页面主体（内联压缩 CSS/JS，约 59 KB）
  vendor/
    tailwind.css              预编译 Tailwind 静态样式（约 14 KB）
    three/                    three.js 0.169.0 压缩版（module + addons）与 LICENSE
    fonts/                    Inter 字体（woff2 子集 + inter.css）
assets/
  icon.ico                    应用图标（exe、快捷方式、ARP）
  favicon.ico                 页面 favicon（轻量四档尺寸）
native/                       C# 原生宿主源码（.NET Framework 4.8，C# 5）
  Program.cs                  入口：日志、DPI、单实例、WebView2 运行时检查
  HostContext.cs              控制器：托盘、自启、显示/会话事件、重建调度
  WallpaperForm.cs            WinForms 窗体 + WebView2 环境与安全设置
  WallpaperHost.cs            桌面壁纸层拓扑探测、挂载、自检
  InputForwarder.cs           桌面层鼠标输入转发（CDP Input.dispatchMouseEvent）
  WheelHook.cs                全局滚轮钩子（WH_MOUSE_LL）
  NativeMethods.cs            Win32 P/Invoke 声明
  Log.cs                      宿主日志
  app.manifest                DPI 感知与兼容性清单
  web/preload.js              注入页面的控制台固定定位/自动淡隐状态机
installer/
  Product.wxs                 WiX 3.14 安装包定义
  shortcuts.xsl               heat 转换：桌面/开始菜单快捷方式与空目录清理
  wix/                        WiX UI 本地化（WixUI_zh-CN.wxl、WixUI_en-us.wxl）
scripts/
  build-native.ps1            用系统 csc.exe 编译宿主并暂存 dist\秘境星仪\
  build-msi.ps1              调用原生构建 + WiX heat/candle/light 生成 MSI
  smoke.js                    Node 冒烟测试（启动 dist exe 经 CDP 校验）
  perf.js                     Node 性能采样（冷启动、内存/CPU、rAF、产物大小；输出 release/perf-native.txt）
  gen-icon.py                 程序化生成黑金浑天仪图标（assets/icon.ico、build/icon.png）
build/icon.png                图标 512x512 母版
release/                      发布与测试产物（已忽略，不入库）：MSI、smoke 截图、perf-native.txt 等
docs/
  native-refactor-spec.md     v2.0.0 原生重构规格（已完成）
  screenshots/                效果截图
  original-gemini-export.html 原始 Gemini Canvas 导出文件
package.json                  项目元数据与构建脚本入口
```

构建缓存与产物目录（`.cache/`、`dist/`、`release/`、`installer/obj/` 等）已在 `.gitignore` 中忽略。

## 常见问题

**启动时提示需要 Microsoft Edge WebView2 运行时？**

Windows 11 与绝大多数 Windows 10 已自带 WebView2 Runtime。若系统缺失（常见于精简版系统），程序会弹窗询问是否打开 Microsoft 官方下载页；也可手动访问 <https://developer.microsoft.com/microsoft-edge/webview2/> 安装 Evergreen Bootstrapper，完成后重新启动「秘境星仪」。极少数未更新的 Windows 10 还需确认已安装 .NET Framework 4.8。

**安装或运行时 SmartScreen 提示「未知发布者」？**

安装包与 exe 未做代码签名，属预期行为。点击「更多信息 → 仍要运行」即可。

**桌面/开始菜单没有出现快捷方式，或勾选「开机自启」后不生效？**

部分安全软件（如 360）可能拦截未签名程序创建快捷方式或写入启动项。请在安全软件中放行后重新运行 MSI 进行修复，或在托盘菜单中确认「开机自启」的实际勾选状态（菜单每次打开都会按注册表实际值回显）。

**控制台不出现，或拖拽/滚轮没有反应？**

- 仅铺设主显示器，控制台热区在屏幕右下角（底部任务栏区域内不触发）。
- 拖拽与滚轮只在**桌面空白层**生效；在任务栏、其他应用窗口、控制台面板上操作不会传递到壁纸。
- 在桌面空白处拖拽时出现系统原生的拖拽选框属正常现象（`Progman` 子窗口固有行为），不影响旋转。
- 页面异常时可通过托盘菜单 →「重新加载」重载页面；仍异常请查看日志。

**控制台的「全屏」「导出」按钮在壁纸层中表现如何？**

以原页面逻辑与 WebView2 的行为为准；壁纸窗口位于桌面图标下方，不会进入前台任务栏。

**字体/中文显示？**

Inter 字体仅包含拉丁子集，中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。

**日志与用户数据在哪里？如何清理？**

- 日志：`%LOCALAPPDATA%\MijingXingyi\host.log`（超过 512 KB 自动截断重写）。
- WebView2 用户数据：`%LOCALAPPDATA%\MijingXingyi\WebView2`。
- 卸载时安装目录、快捷方式、`HKCU\Software\MijingXingyi` 与自启值会清理，但上述用户数据目录会保留；如需彻底清理，退出程序后手动删除 `%LOCALAPPDATA%\MijingXingyi` 即可。

**构建时提示「秘境星仪正在运行」？**

构建脚本会检测同名进程。请先从托盘菜单退出，再重新执行构建。

## 版本历史

### 2.0.0（当前版本）

- **架构重构**：由 Electron 改为 C#（.NET Framework 4.8）WinForms 原生宿主 + 系统 WebView2 运行时；不再依赖 Node.js / Electron，移除旧 `electron/` 目录与 `scripts/afterPack.js`。
- **体积大幅下降**：MSI 由 112,058,368 字节（约 106.9 MB）降至 1,490,944 字节（约 1.42 MB）；宿主 exe 387,072 字节，`dist\秘境星仪\` 全部 28 个文件合计 2,370,558 字节（2.26 MB）。
- **性能实测（本机）**：相比旧版 Electron，冷启动就绪约 0.94 s（旧版约 1.88 s），空闲 CPU 单核约 90.6%（旧版约 129.9%），rAF 约 105.8 fps（旧版约 88.7 fps）；宿主自身 WorkingSet 47.7 MiB（旧版 149.3 MiB），页面子进程内存与旧版接近（进程树总计约 1.12 GiB 对约 1.21 GiB）。详见「性能实测」小节与 `release\perf-native.txt`。
- **功能对齐旧版**：桌面壁纸层挂载与自检、拖拽旋转、滚轮缩放、右下角控制台自动淡隐/悬停浮现、点击折叠、托盘菜单（开机自启/重新加载/退出）、单实例气泡、锁屏暂停、显示设置变化重挂载、日志。
- **安装体验**：当前用户级安装（`perUser`，无需管理员）、中文向导、安装目录 `%LOCALAPPDATA%\Programs\秘境星仪`、桌面/开始菜单快捷方式、完成页「立即启动」；沿用 `UpgradeCode` 支持从 Electron 1.x 自动升级；安装/升级前自动关闭运行中的旧进程；纯卸载清理安装目录、快捷方式、注册表项与自启值，升级时保留开机自启设置；用户数据目录升级/卸载均保留。
- **前端资源优化**：Tailwind Play CDN 运行时（407,279 字节）替换为预编译静态 `tailwind.css`（14,326 字节）；Three.js 与 addons 经 esbuild 压缩；`index.html` 内联压缩至 59,142 字节；`app/` 合计约 1.0 MB。新增轻量页面 favicon（`assets/favicon.ico`）。
- **构建链**：系统自带 `csc.exe` 编译 + 脚本自动获取 WebView2 SDK 与 WiX 3.14.1；`scripts/build-msi.ps1` 使用 PowerShell 7 完成 heat/candle/light 打包。

### 1.x 简要历史（Electron 版）

- **1.0.0 – 1.2.0**：Electron 桌面版早期迭代。
- **1.3.0**：更名为「秘境星仪」，代码迁至公开仓库并发布 v1.3.0 Release。
- **1.3.1**：全新黑金浑天仪图标；安装包由 129.2 MB 降至 112.1 MB（仅保留 `zh-CN` / `en-US` 语言包、移除 `dxcompiler.dll`、MSI 启用 LZX 高压缩）；未单独发布 Release。

## 许可证

- 本项目以 **MIT** 许可发布（见 `package.json` 的 `license` 字段）。
- 内置 three.js 采用 MIT 许可，许可全文见 `app/vendor/three/LICENSE`；Inter 字体、Tailwind CSS 等第三方资源遵循各自原始许可。

## 相关文档

- `docs/native-refactor-spec.md`：v2.0.0 原生重构规格与协作契约（状态：已完成），记录宿主行为、输入转发、托盘自启、构建与打包约定。
- `docs/original-gemini-export.html`：重构前的原始 Gemini Canvas 导出文件。
- `docs/screenshots/`：效果截图。
- `release\perf-native.txt`：执行 `node scripts/perf.js` 生成的性能采样报告（构建产物，不入库）。
