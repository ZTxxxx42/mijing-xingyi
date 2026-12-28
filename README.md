# 秘境星仪 · 3D 动态桌面壁纸

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（Three.js 单页应用）离线化，并封装为 Windows x64 原生桌面应用与 MSI 安装包。启动后以**桌面壁纸模式**运行：铺满主屏、位于桌面图标下方、不占任务栏、不进 Alt-Tab，类似 Wallpaper Engine。

v2.0.0 起，应用已从 Electron 全面重构为**极小的 C# 原生宿主（.NET Framework 4.8）+ 系统 WebView2 运行时**。当前 **v2.1.1** 的 MSI 安装包约 1.44 MB（另有内嵌同一 MSI、带金色应用图标与黑金星轨自定义安装向导的 EXE 安装引导程序约 1.61 MB），不再随包分发整套 Chromium/Node.js，也不需要 Node.js 或 Visual Studio 才能构建。v2.1.1 包含首次使用引导卡片、主题色鼠标光轨 / 微准星与点击特效、主题星盘自定义光标（独立浏览器预览自绘星盘光标 + 宿主交互命中区星盘叠加）、碎屏退出动画，以及自绘安装向导。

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
  - 屏幕右下角「秘境星仪控制台」：启动后显示约 4 秒自动淡出，鼠标移到右下角缓慢浮现，移开约 1.8 秒淡出；面板提供 4 套主题、圆环数量、旋转速度、辉光强度、星云与星尘浓度、神秘能量强度，以及暂停 / 复位 / 全屏 / 导出；标题栏 `?` 按钮可随时重播新手引导。
- **首次启动引导卡片**：首次启动约 1.1 秒后底部浮现 3 步引导（拖动旋转 · 探索星仪 / 滚轮缩放 · 四境流光 / 控制台与系统托盘），支持上一步 / 下一步 / 跳过，`Esc` 或点击关闭；已读状态记录在 `localStorage` 键 `mj_onboard_done_v2`；配色随当前主题（金 / 银青 / 翠 / 紫）变化；在宿主的壁纸层中卡片按钮同样可点击。
- **运行时视觉特效**：主题色自适应鼠标星尘光轨、旋转星盘微准星与点击波纹 / 符文环 / 星火 / 晶屑；仅作用于桌面层，使用独立全屏画布 `#mj-fx-canvas`（`pointer-events: none`，不拦截任何输入）。运行时约 30 fps 节流、DPR 上限 1.5；光标停止移动后光轨约 1 秒内散尽，静置约 3.6 秒后微准星淡出，特效 rAF 循环自动休眠，空闲零额外绘制开销。光标行为因运行环境而异：独立浏览器预览时启用随主题换色的自绘星盘光标（可交互元素显示星盘指针态，文本输入保留系统文本光标）；指针静止约 3.6 秒时先切回 CSS 静态主题星盘（`html.mj-cursor-idle`，指针不消失）再淡出画布星环并休眠，再次移动 / 按下时先抬升画布星环透明度再移除 idle 类，两者短暂交叠、无无指针空窗；`#loader` 始终显示 CSS 主题星盘，加载层淡出后由画布星环接管。桌面壁纸宿主模式下不隐藏也不替换系统指针，仅在控制台 / `#btn-toggle-ui` / 引导卡片等交互命中区于画布上叠加 30 px 主题星盘图形，交互命中区内跳过空闲淡出使星盘常驻，离开命中区后恢复空闲淡出与休眠，点击也会刷新活动时间并唤回星盘。
- **碎屏退出动画**：托管退出（托盘菜单 → 退出）时播放约 1.66 秒玻璃碎裂转场后退出：放射状裂纹 → 短暂蓄力 → 画面碎裂坠落；宿主设 3000 ms 兜底定时器，页面无响应时仍会强制完成退出。独立浏览器中按 `Ctrl+Shift+E` 可预览该动画（不会退出宿主）。
- **启动加载优化**：加载层标题「秘境星仪」、副标题「正在唤醒神圣几何法阵...」，圆环与标题间距收紧，视觉更紧凑。
- **自定义安装向导**：双击安装 EXE 进入黑金星轨主题 WinForms 向导（760×476、圆角无边框、可拖动），依次完成「环境准备 → 安装选项 → 部署完成」；可选择「安装完成后立即启动 秘境星仪」与「快速静默安装（使用当前引导界面进度条）」，内嵌 MSI 安装进度与完成页上手指引；安装中拦截 Alt+F4，需要重启（退出码 3010/1641）时提示重启且不自动启动应用。
- **系统托盘**：单击或右键弹出菜单——开机自启（默认关闭，按注册表实际状态回显）、重新加载、退出。
- **单实例**：重复启动时不会开第二个进程，已有实例弹出托盘气泡提示。
- **稳定的桌面生命周期**：每 4 秒自检壁纸层挂载状态并自动重挂载；锁屏时暂停输入与渲染，解锁后恢复；显示设置变化（分辨率、缩放等）自动重挂载并更新页面尺寸。
- **60fps 渲染节流**：渲染循环按 ≥15.5 ms 间隔执行（约 60 fps 封顶），降低动态壁纸常驻渲染的 CPU 占用，拖拽与滚轮交互仍保持流畅；特效层在空闲时自动休眠，不增加持续渲染开销。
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

### 安装包（交付物）

`release\` 下产出两个安装文件，内容等价（EXE 内嵌同一份 MSI），任选其一即可：

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `release\秘境星仪-2.1.1-x64-安装.exe`（推荐） | **1,688,576 字节（约 1.61 MB）** | 带金色应用图标的安装引导程序，双击显示黑金星轨自定义安装向导；详见下文「EXE 安装引导程序」 |
| `release\秘境星仪-2.1.1-x64.msi` | **1,511,424 字节（约 1.44 MB）**（旧版 Electron v1.3.1 为 112,058,368 字节，约 106.9 MB） | 标准 MSI 安装包；Windows 资源管理器对其固定显示系统通用图标 |

- MSI SHA256（最终构建）：`045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA`
- 安装 EXE SHA256（最终构建）：`D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9`
- MSI ProductCode：`{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`；UpgradeCode 保持 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}` 不变。
- 核验内嵌 MSI 与 `release\秘境星仪-2.1.1-x64.msi` 字节级一致：`node scripts/verify-setup.js`（27 项检查，成功输出 `SETUP_VERIFY_OK`，详见「从源码构建」）

> GitHub Releases 页面的发布资产命名为 `MijingXingyi-2.1.1-x64-Setup.exe` 与 `MijingXingyi-2.1.1-x64.msi`（另附 `SHA256SUMS.txt`），内容分别与本地 `release\秘境星仪-2.1.1-x64-安装.exe`、`release\秘境星仪-2.1.1-x64.msi` 一致。
>
> 每次重新打包时 MSI 的 PackageCode 与安装 EXE 内嵌的 MSI 都会重新生成，两个文件的哈希随之变化；正式下载请以 [Releases 页面](https://github.com/ZTxxxx42/mijing-xingyi/releases) 公布的校验值为准。

#### EXE 安装引导程序

- **为什么需要**：Windows 资源管理器对 `.msi` 文件固定显示系统通用图标（`Msi.Package\DefaultIcon = msiexec.exe,0`，且无 `IconHandler`），MSI 内的 `ARPPRODUCTICON` 只作用于「应用和功能」与快捷方式，无法改变 `.msi` 文件本身的图标。EXE 引导程序把金色应用图标嵌入文件本身（`assets\icon.ico`），并把同一份 MSI 作为托管资源内嵌（资源名 `MijingXingyiSetup.EmbeddedMsi`）。
- **双击行为（v2.1.1 自定义安装向导）**：无参数双击时显示自绘的黑金星点主题 WinForms 向导（760×476、圆角无边框、可拖动），不再弹出官方 MSI 交互向导。向导共 3 步：
  1. **环境准备**：自检操作系统（64 位 Windows 10/11）、.NET Framework 4.8、WebView2 Runtime 版本；未检测到 WebView2 时提供官方下载链接。
  2. **安装选项**：显示安装目录（`%LOCALAPPDATA%\Programs\秘境星仪`，仅当前用户、免管理员提权）与「自动创建桌面与开始菜单快捷方式」说明；可切换两个选项——「安装完成后立即启动 秘境星仪」（默认勾选）与「快速静默安装（使用当前引导界面进度条）」（默认勾选）。
  3. **部署完成**：显示内嵌 MSI 安装进度（`msiexec` 阶段配合引导进度条；未完成前渐进至 90%，完成后跳至 94% 并进入完成页）；成功页展示拖动旋转 / 滚轮缩放 / 控制台与托盘的上手指引，需要重启时改为提示重启且不自动启动应用，失败时显示错误信息。
- **安装模式**：
  - 勾选「快速静默安装」：调用 `msiexec /i <内嵌MSI> /qn /norestart`，全程只显示引导界面自己的进度条；
  - 不勾选：调用 `msiexec /i <内嵌MSI> /passive /norestart`，显示 MSI 轻量进度条，仍不弹官方交互向导，避免双界面。
  - 内嵌 MSI 释放到临时目录 `%TEMP%\MijingXingyiSetup-*`，结束后自动清理临时目录；不下载、不安装任何额外组件。
  - 安装进行中会拦截关闭（Alt+F4 / 标题栏关闭 / 任务栏关闭），避免强杀进程导致 `msiexec` 与临时目录残留。
  - 向导模式返回真实退出码：成功 `0`；需要重启 `3010` / `1641`（界面提示重启且不自动启动应用）；失败返回 `msiexec` 非零退出码（或 `1`）；用户取消 `0`。
- **命令行参数（无窗口 CLI 模式）**：只要携带任意参数（包括 `/quiet`、`/qn`、`/passive`、`/norestart`、`/s`、`/qb`）即不显示向导，直接透传给 `msiexec`：
  - `/quiet`（或 `/qn`、`/s`）、`/qb`、`/passive`、`/norestart`：透传给 `msiexec`（静默模式返回 `msiexec` 原始退出码；图形/被动模式用户取消 1602 视为正常结束）。
  - `--extract <目录>`：仅释放内嵌 MSI 到指定目录，不启动安装。
  - `--sha256`：输出内嵌 MSI 的 SHA256、字节数与文件名，以两个空格分隔。
  - `--help`：打印用法并退出（exit 0）；不支持参数或 `--extract` 缺少目录时退出码为 2；成功码按 `0` / `3010` / `1641` / `1602` 判定，`finally` 中清理临时目录。
  - 静默安装示例：`release\秘境星仪-2.1.1-x64-安装.exe /quiet /norestart`（本机已验证安装成功退出码为 `0`）。
- **版本信息**：ProductName / CompanyName 为「秘境星仪」，FileVersion / ProductVersion 为 `2.1.1.0`，OriginalFilename 为 `秘境星仪-2.1.1-x64-安装.exe`。
- **清单**：`installer\Setup\setup.manifest` 声明 `asInvoker`（无需管理员），不声明 `dpiAware`，由系统 DPI 虚拟化整体缩放自定义向导，避免高 DPI 下布局错位。

### 安装步骤

1. 双击 `秘境星仪-2.1.1-x64-安装.exe`（推荐）运行黑金星轨自定义安装向导；也可直接双击 `秘境星仪-2.1.1-x64.msi` 使用 WiX 官方简体中文向导，或使用命令行静默安装：`release\秘境星仪-2.1.1-x64-安装.exe /quiet /norestart`。
2. 安装范围固定为**当前用户**（`perUser`），无需管理员权限，默认安装到 `%LOCALAPPDATA%\Programs\秘境星仪`。
3. 安装过程会自动创建桌面快捷方式与开始菜单快捷方式「秘境星仪」。
4. 向导默认在完成后启动「秘境星仪」（可取消勾选）；即使不启动，也可随时从桌面或开始菜单启动。
5. 卸载：Windows「设置 → 应用 → 已安装的应用 → 秘境星仪」→ 卸载；或命令行 `msiexec /x {02DEF438-CB1E-440C-88C0-B8C96EBDB8EA} /qn`（本机已验证卸载成功退出码为 `0`、无残留）。
6. 若 `msiexec` 返回 `3010` 或 `1641`（需要重启），请保存工作后手动重启再使用；向导模式会给出重启提示且不会自动启动应用。

安装包（EXE 引导程序与 MSI）与主程序**均未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」即可。

### 从旧版本升级（v1.x / v2.0.0 / v2.1.0）

- 2.1.1 沿用旧版的 `UpgradeCode`（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），并保持 `MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`；直接运行新版安装包（`-安装.exe` 或 `.msi` 均可，前者最终调用的仍是同一份 MSI）即可从 Electron 1.x、2.0.0 或 2.1.0 自动升级：安装程序会自动关闭正在运行的「秘境星仪.exe」（先礼貌关闭，必要时强制结束），随后由 MajorUpgrade 自动卸载旧版，再安装 2.1.1。2.0.0 与 2.1.0 均已被 2.1.1 取代（2.1.0 的 ProductCode 历史值为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`，升级时由 MajorUpgrade 自动卸载）。
- **开机自启保留**：升级触发旧版卸载时不会删除 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的「秘境星仪」值；新版首次启动会把该值刷新为新版 exe 路径。因此之前在旧版中开启的开机自启会继续生效。
- **用户数据保留**：页面用户数据目录 `%LOCALAPPDATA%\MijingXingyi\WebView2` 与日志 `%LOCALAPPDATA%\MijingXingyi\host.log` 在升级与卸载时都不会被删除；首次使用引导的已读标记保存在该用户数据目录的 `localStorage` 中。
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
| 启动后 | 屏幕右下角出现「秘境星仪控制台」，约 4 秒后自动淡出；首次启动约 1.1 秒后底部浮现新手引导卡片 |
| 引导卡片 | 3 步介绍拖动旋转 / 滚轮缩放 / 控制台与托盘；点「下一步」「开始探索」「跳过」、按 `Esc` 或点击关闭；读过后不再自动弹出 |
| 控制台标题栏 `?` | 随时重播新手引导卡片 |
| 鼠标移到屏幕右下角 | 控制台缓慢浮现；移开约 1.8 秒后淡出；在面板上操作时保持显示 |
| 桌面空白处按住左键拖动 | 旋转球体与环，切换观察角度（桌面会同时出现系统原生拖拽选框） |
| 桌面空白处滚动滚轮 | 向上滚放大、向下滚缩小（一格滚轮对应 120 deltaY） |
| 桌面层移动 / 点击鼠标 | 触发主题色星尘光轨、微准星与点击波纹 / 星火 / 晶屑特效 |
| 桌面图标 | 照常使用；图标始终位于壁纸之上，可点击/双击打开、右键弹出系统菜单 |
| 托盘单击 / 右键 | 弹出菜单：开机自启、重新加载、退出（退出时播放约 1.66 秒碎屏动画） |
| 独立浏览器预览 | 直接打开 `app/index.html` 可体验特效与引导；按 `Ctrl+Shift+E` 预览碎屏退出动画（不会退出宿主） |

补充说明：

- **输入范围**：拖拽与滚轮仅作用于桌面壁纸层——在任务栏、其他应用窗口或控制台面板上滚动不会缩放画面；拖拽旋转进行中不转发滚轮；轻点（位移未超过 3 px 阈值的单击）会被忽略，不触发页面交互。
- **控制台**：面板与右下角圆形小按钮都保留；鼠标进入热区（面板/按钮外扩 48 px，并裁剪到工作区内）时浮现，距屏幕边缘 16 px 定位。
- **新手引导卡片**：`#mj-onboard` 由 `app/fx.js` 懒创建，首次启动 1.1 秒后显示，已读状态写入 `localStorage` 键 `mj_onboard_done_v2`。引导卡片矩形会经 `native/web/preload.js` 并入 `hitRects`（MutationObserver 监听显隐），宿主输入转发在命中区内切换为面板模式，因此在壁纸层中可直接点击卡片按钮。卡片配色随当前主题变量（accentStrong / glowSoft / iconGlow 等）联动金、银青、翠、紫四套主题。
- **视觉特效**：全屏 2D 画布 `#mj-fx-canvas`（`z-index: 35`，`pointer-events: none`）不拦截任何输入。宿主仅在桌面层光标移动 ≥2 px、进出桌面层或 `interactive` 变化时发送 `cursor` 消息（含 `interactive` 字段，表示光标位于桌面层且落在控制台 / `#btn-toggle-ui` / 引导卡片命中区内），左键按下时发送 `clickEffect` 消息；独立浏览器环境（不存在 `window.__XG_ENV__`）直接监听本地指针事件。特效绘制约 30 fps 节流（`RUNTIME_FRAME_MS=31`）、DPR 上限 1.5；光标静止后轨迹约 0.34 秒淡出、微准星静置约 3.6 秒后淡出，全部收敛后 rAF 循环自动停止，空闲零额外开销。宿主模式下光标位于交互命中区（`interactive` 为 true）时跳过 3.6 秒空闲淡出并刷新计时，星盘叠加常驻，离开命中区后恢复空闲淡出与 rAF 休眠。
- **主题星盘自定义光标**：`app/fx.css` 在 `:root` 定义 `--mj-cursor` / `--mj-cursor-pointer`（黑曜鎏金默认 32×32 星盘 SVG data-URI，热点 16 16），由 `app/fx.js` 的 `buildCursorSVG(palette, isPointer)` 按当前主题 accent / secondary 生成并通过 `applyThemePalette` 实时写入变量。仅独立浏览器模式（无 `window.__XG_ENV__`）在指针移动 / 按下时给 `html` 添加 `mj-custom-cursor` 类，隐藏系统指针并替换为星盘光标（可点击控件为星盘指针态、文本输入保留 `cursor: text`）；指针静止约 3.6 秒时给 `html` 添加 `mj-cursor-idle`，先由 CSS 静态主题星盘接管基础区域光标（交互控件仍用指针态），随后画布星环淡出、rAF 休眠，静止时指针不消失；再次移动 / 按下时先将画布星环 alpha 抬至 ≥0.85，待其重新可见后由 `restoreDynamicCursorIfReady` 移除 `mj-cursor-idle`，与 CSS 星盘短暂交叠、无无指针空窗。`#loader`（`z-index: 50`）不在 `cursor: none` 列表内，始终显示 `var(--mj-cursor)`，加载层淡出后由画布星环接管。指针移出、页面隐藏 / 卸载、窗口失焦、碎屏退出（`body.mj-exiting` 时 `#canvas-container` 禁用指针事件、`enableCustomCursor` 直接返回）以及拖拽中 `pointerup` / `pointercancel` 落在视口外或页面失焦时调用 `releaseCustomCursor()` / `disableCustomCursor()` 移除相关类（含 `mj-cursor-idle`）恢复系统指针；`body.mj-exiting` 下兜底 CSS 显式覆盖各 ID、交互控件与滑块 thumb 伪元素以保证特异性。宿主模式绝不添加 `mj-custom-cursor` 或 `mj-cursor-idle`、绝不使用 `cursor: none`；系统指针始终可见，仅在 `cursor` 消息 `interactive: true` 时于交互命中区叠加 30 px 主题星盘位图（纯视觉），并在交互区内跳过 3.6 秒空闲淡出（保持 `targetAlpha=1` 并刷新计时），点击时刷新活动时间并在未退出且指针在页面内时唤回星盘；离开交互命中区后恢复原空闲淡出与 rAF 休眠。
- **开机自启**：默认关闭。开启后写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名「秘境星仪」，值为带引号的 exe 完整路径。
- **单实例**：再次启动 exe 时，第二个进程立即退出，已有实例弹出托盘气泡「已在桌面壁纸层运行。将鼠标移到屏幕右下角可显示控制台。」。
- **锁屏与显示变化**：锁屏时暂停输入轮询与 WebView 渲染，解锁后恢复并自检挂载；分辨率/缩放变化时更新窗口边界、重新挂载并向页面发送新的环境尺寸。
- **退出**：托盘菜单 → 退出。宿主先停止输入转发、钩子、定时器并隐藏托盘图标，向页面发送 `exitShatter` 播放约 1.66 秒碎屏动画，页面回发 `exitShatterDone` 后完成退出；宿主同时设 3000 ms 兜底定时器，页面无响应或 WebView2 未就绪时直接退出。等待退出期间以 `Exiting`（正在退出或已进入碎屏等待）为统一判据，不再重建窗口。进程结束后桌面恢复原壁纸。
- **日志**：`%LOCALAPPDATA%\MijingXingyi\host.log`，记录启动、WebView2 版本、挂载拓扑、重建原因、输入/CDP 异常、碎屏退出握手与退出；超过 512 KB 时截断重写。

## 架构说明

### 从 Electron 到原生宿主

| 维度 | v1.x（Electron 1.3.1） | v2.1.1（原生宿主） |
| --- | --- | --- |
| MSI 体积 | 112,058,368 字节（约 106.9 MB） | 1,511,424 字节（约 1.44 MB，约为旧版的 1/74） |
| 渲染引擎 | 随包分发完整 Electron（Chromium + Node.js） | 系统共享的 Microsoft Edge WebView2 Runtime |
| 渲染节奏 | 持续 rAF 渲染，未节流（本次实测 rAF 回调约 58.2 fps，随整机负载波动） | 渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶，实测实际渲染约 54.9 fps）；特效层 30 fps 节流且空闲自动休眠 |
| 宿主进程 | Electron 主进程 + 渲染/GPU/工具进程（内置 Chromium） | 单个 WinForms 宿主（`秘境星仪.exe`，392,704 字节）+ 系统 WebView2 运行时进程组（页面仍运行在 Chromium 内核中） |
| 运行依赖 | 仅 Windows 10/11 x64 | Windows 10/11 x64 + WebView2 Runtime（Win11/多数 Win10 自带）+ .NET Framework 4.8（自带） |
| 桌面层交互 | koffi 调 Win32 + uiohook 全局滚轮 + `sendInputEvent` | 直接 P/Invoke Win32 + `WH_MOUSE_LL` 全局滚轮 + CDP `Input.dispatchMouseEvent`；v2.1.1 通过 `cursor`（含 `interactive`）/ `clickEffect` / `exitShatter` 消息驱动页面特效、交互区光标叠加与退出动画 |
| 视觉特效与引导 | 无 | `app/fx.js` + `app/fx.css`：主题色鼠标光轨 / 微准星、点击特效、碎屏退出动画、首次启动引导卡片与 `?` 重播 |

> 宿主自身不含浏览器内核：exe（392,704 字节）加上 3 个 WebView2 SDK DLL（共 947,280 字节）仅约 1.3 MB；页面运行在系统共享的 WebView2 运行时中。`dist\秘境星仪\` 构建产物共 30 个文件、2,444,230 字节（约 2.33 MB）。

### 性能实测（2.1.0 基准，2.1.1 沿用）

> v2.1.1 未改动渲染循环与特效性能路径，`node scripts/perf.js` 复测输出 `PERF_OK`，性能与 2.1.0 基本持平；下表保留 2026-12-28 的 2.1.0 实测数据作为基准。

以下为 `node scripts/perf.js` 于 2026-12-28 在本机（Windows 11 build 26300 x64、20 逻辑核心、WebView2 Runtime 159.0.0.0、屏幕 CSS 1536×960 @ DPR 1.25 即物理约 1920×1200、Node v26.12.1）对 `dist\秘境星仪\秘境星仪.exe` 与仓库遗留的旧版 `release\win-unpacked\秘境星仪.exe` 的采样结果，原始报告见 `release\perf-native.txt`（构建产物，不入库）：

| 指标 | v2.1.0 原生宿主 | 旧版 Electron 1.3.1 | 说明 |
| --- | --- | --- | --- |
| 冷启动 spawn → 页面就绪 | 平均 1639.7 ms（1293–2174 ms，3 次） | 2871 ms | 原生版「就绪」指 canvas / WebGL / 控制台均已可用（spawn → CDP target 平均 865.3 ms，708–1122 ms；spawn → 下一帧平均 1651.7 ms）；旧版仅判定 canvas 尺寸 > 0 且 WebGL 版本非空 |
| 空闲稳态内存（页面就绪静置 6 s） | 宿主 WorkingSet 47.3 MiB（Private 27.8 MiB）；子进程合计（6 个）1066.2 MiB；进程树总计（7 进程）1113.5 MiB（Private 876.6 MiB）；10 s 窗口末参考 1082.5 MiB | 宿主 149.3 MiB（Private 115.0 MiB）；子进程合计（3 个）965.2 MiB；进程树总计（4 进程）1114.4 MiB（Private 960.8 MiB）；10 s 窗口末参考 1091.8 MiB（Private 935.0 MiB） | 高负载 WebGL 页面本身占用为主，WebView2 子进程内存与旧版内置 Chromium 相近；宿主自身明显更小 |
| 空闲 CPU（约 10 s 窗口） | 合计单核 46.73%（宿主 0.45% + 子进程 46.28%；10.431 s 窗口，合计 CPU 4.875 s） | 合计单核 172.37%（宿主 3.97% + 子进程 168.40%；10.624 s 窗口，合计 CPU 18.313 s） | 100% = 占满 1 个逻辑核心；v2.1.0 较 v2.0.0 历史基线（空闲单核约 57.6%）进一步下降 |
| 页面渲染帧率（约 3 s） | 54.89 fps 实际渲染帧（165 帧 / 3005.8 ms；同期 rAF 回调 497 次） | 58.16 fps（rAF 回调口径，175 帧 / 3009.1 ms） | 原生版渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶）；旧版为未节流 rAF，两者口径不同，且数值随整机负载波动，不能直接等同对比 |

> 口径说明：
> - 本表中的「空闲」指无用户操作、无鼠标/键盘输入且页面可见；动态壁纸的 Three.js 渲染循环会持续渲染，因此空闲 CPU 反映的是持续渲染开销，并非 0%，数值受整机当前负载影响可能有小幅波动。
> - 内存为工作集（WorkingSet）/ 私有字节（Private）口径：WorkingSet 含共享内存，多进程架构下进程树求和会高于实际物理内存增量，仅用于同口径对比。
> - 原生版的 CPU 下降主要来自 60 fps 渲染节流；v2.1.0 的鼠标 / 点击特效画布在空闲时自动休眠（rAF 停止），不产生额外绘制开销，使空闲 CPU 由 v2.0.0 历史基线（约 57.6% 单核）降至约 46.7%（单核）。渲染帧率随之封顶在约 54.9 fps（实际渲染帧）；旧版 Electron 为未节流 rAF，本次 rAF 回调约 58.16 fps。
> - 本次采样未执行 MSI 安装/卸载，直接运行现有 `dist` 产物；`release\win-unpacked` 为旧版 Electron 打包产物，仅作对照。内存、CPU 与帧率受显卡、驱动、屏幕刷新率与后台负载影响较大，数值随整机负载波动，以上仅代表该测试机当次结果。换用 WebView2 的主要收益是安装包与磁盘体积（MSI 约 1.44 MB 对约 106.9 MB）、冷启动就绪更快与持续渲染 CPU 更低，而非页面内存的大幅下降。

### 原生宿主模块（`native/`）

- `Program.cs`：入口。初始化日志 → 系统 DPI 感知 → 命名 Mutex 单实例（第二实例经命名事件通知已有实例）→ 检查 WebView2 Runtime（缺失时弹窗并可打开官方下载页）→ 进入消息循环。
- `HostContext.cs`：控制器。托盘图标与菜单、开机自启注册表读写与路径同步（`SyncLoginItemPath`）、单实例激活气泡、显示设置变化（`DisplaySettingsChanged`）与锁屏会话事件（`SessionSwitch`）、窗口重建调度与退出清理。退出流程（`QuitApp`）向页面发送 `{"type":"exitShatter"}` 并等待 `exitShatterDone`（3000 ms 兜底定时器 `exitFallbackTimer`）；等待期间以 `Exiting`（`isQuitting || exitShatterPending`）为统一判据，停止输入转发 / 滚轮钩子 / 各定时器并隐藏托盘图标，防止重建窗口竞态；`exitShatterDone` 仅在 `exitShatterPending` 状态被接受，防止页面脚本越权退出；WebView2 未就绪或消息投递失败时直接 `FinishQuit`。
- `WallpaperForm.cs`：`FormBorderStyle.None` 的无边框窗体 + WebView2 控件；创建 `%LOCALAPPDATA%\MijingXingyi\WebView2` 用户数据目录，设置浏览器参数、禁用右键菜单/状态栏/缩放/浏览器快捷键、自动拒绝权限请求、导航白名单（仅 `https://app.local/`），并通过虚拟主机映射将 `app.local` 指向 `app\` 目录；启动前将 `window.__XG_ENV__` 与控制台 preload 注入为文档创建脚本。保留 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 环境变量透传，供冒烟测试注入 CDP 调试端口。
- `WallpaperHost.cs`：桌面壁纸层挂载。探测 raised / classic 桌面拓扑，`SetParent` 到 `Progman`（或经典拓扑的 `WorkerW`）并按 z 序插到 `SHELLDLL_DefView` 之下，每 4 秒校验父窗口、样式、矩形与可见性，失效自动重挂载或重建。
- `InputForwarder.cs`：输入转发。60 Hz 轮询光标与左键，`WindowFromPoint` + `GetAncestor` 判定桌面层，维护 idle/pending/drag/panel 状态机，经 CDP `Input.dispatchMouseEvent` 注入拖拽与滚轮事件。v2.1.1 新增：桌面层光标移动 ≥2 px、进出桌面层或 `interactive` 变化时发送 `{"type":"cursor","x","y","inside","interactive"}`（`interactive` 为光标位于桌面层且位于 `panel.HitRects` 内，供页面在交互命中区叠加主题星盘图形），桌面层左键按下时发送 `{"type":"clickEffect","x","y"}`；`panel.HitRects` 现在包含引导卡片矩形，命中时走面板模式。宿主窗口为桌面壁纸常驻层（`WS_CHILD + WS_EX_TOOLWINDOW + WS_EX_NOACTIVATE` 挂到 `Progman`/`WorkerW`，位于桌面图标层之下，不激活不抢焦点、不接收真实鼠标事件），代码中不存在 `ShowCursor` / `SetSystemCursor` / `SetCursor` / `WM_SETCURSOR` / `LoadCursor`，系统指针从未被隐藏或替换。
- `WheelHook.cs`：独立线程的 `WH_MOUSE_LL` 低级鼠标钩子，采集全局滚轮增量并交给输入转发器过滤。
- `NativeMethods.cs` / `Log.cs` / `app.manifest`：Win32 P/Invoke 声明、日志、系统级 DPI 感知清单（`app.manifest` 版本 2.1.1.0）。
- `web/preload.js`：注入页面的控制台状态机（固定定位、热区计算、自动淡隐/悬停浮现、折叠交互），通过 `window.chrome.webview` 与宿主交换 `state` / `hover` / `shown` / `env` 消息；v2.1.1 新增用 MutationObserver 监听 `#mj-onboard` 显隐并并入 `hitRects`，以及把宿主的 `cursor` / `clickEffect` / `exitShatter` 消息转发给 `window.__MJ_FX__`（`cursor` 转发为 `onCursor(x, y, !!inside, !!interactive)`，兼容旧 3 参数调用，`interactive` 缺省 `false`），并在碎屏动画完成后向宿主回发 `exitShatterDone`。

### 页面特效与引导（`app/fx.js`、`app/fx.css`）

- `app/fx.css`：加载层排版（`#loader` 标题 / 副标题样式与间距）、全屏特效画布 `#mj-fx-canvas`（`z-index: 35`、`pointer-events: none`）、引导卡片 `#mj-onboard` 与控制台标题栏 `#btn-guide` 按钮样式、独立浏览器模式自定义星盘光标样式（`html.mj-custom-cursor` 下隐藏系统指针、交互控件使用星盘指针态、文本输入保留 `cursor: text`；`html.mj-cursor-idle` 下基础区域交还 CSS 静态主题星盘 `var(--mj-cursor)`、交互控件仍为 `var(--mj-cursor-pointer)`；`#loader`（`z-index: 50`）不在 `cursor: none` 列表内，始终显示 `var(--mj-cursor)`；`body.mj-exiting #canvas-container` 额外 `pointer-events: none`，兜底恢复 `cursor: auto` 时显式补齐各 ID、交互控件与滑块 thumb 伪元素以保证特异性），以及主题 CSS 变量（`--mj-accent` / `--mj-accent-strong` / `--mj-glow` / `--mj-icon-glow` / `--mj-cursor` / `--mj-cursor-pointer` 等）。
- `app/fx.js`：对外暴露 `window.__MJ_FX__`（`onCursor`、`onClick`、`setTheme`、`triggerExitShatter`、`showOnboarding`），内核包含：
  - 四套主题调色板（黑曜金 `obsidianGold`、天青银 `celestialSilver`、秘法翠 `arcaneEmerald`、虚空紫 `voidAmethyst`），跟随控制台主题切换同步 CSS 变量与特效颜色；
  - 运行时鼠标星尘光轨、旋转星盘微准星与点击波纹 / 符文环 / 星火 / 晶屑：`RUNTIME_FRAME_MS=31`（约 30 fps 节流）、DPR 上限 1.5，光标静止后轨迹约 0.34 秒淡出、微准星静置 3600 ms 后淡出，`hasActiveFx()` 收敛后 rAF 循环自动休眠；
  - 主题星盘光标：`buildCursorSVG(palette, isPointer)` 按主题 accent / secondary 生成 32×32 星盘 SVG（普通态与可点击态，热点 16 16），`applyThemePalette` 实时写入 `--mj-cursor` / `--mj-cursor-pointer`；独立浏览器模式在 `pointermove` / `pointerdown` 时调用 `enableCustomCursor()` 添加 `mj-custom-cursor`（检测到 `body.mj-exiting` 直接返回），静止约 3.6 秒且 rAF 即将休眠前由 `enableIdleCursor()` 给 `html` 添加 `mj-cursor-idle`，以 CSS 静态主题星盘接管基础区域光标，随后画布星环淡出、rAF 休眠；再次输入时 `onCursorInput` 先把画布星环 alpha 抬至 ≥0.85，待 `restoreDynamicCursorIfReady()` 在星环重新可见后移除 `mj-cursor-idle`，与 CSS 星盘短暂交叠、不出现无指针空窗；在 `pointerleave` / `mouseleave` / `documentElement mouseleave` / `visibilitychange(hidden)` / `pagehide` / `beforeunload` / 窗口 `blur` / 碎屏退出 `triggerExitShatter`，以及 `pointerup` / `pointercancel` 时指针位于视口外或页面失焦（`isPointerOutsideOrUnfocused`）时调用 `releaseCustomCursor()`（内部 `disableCustomCursor()` 一并移除 `mj-custom-cursor` 与 `mj-cursor-idle`）并清空按下、悬停与 `interactive` 状态；宿主模式不添加上述类、仅根据 `interactive` 在画布上叠加 30 px 主题星盘位图（交互命中区期间刷新 `lastMoveAt` 并保持 `targetAlpha=1`，即星盘叠加常驻，离开命中区恢复空闲淡出与 rAF 休眠），`spawnClickEffect` 也刷新 `lastMoveAt` 并在非退出态且 `cursor.inside` 时恢复 `targetAlpha=1`（原地点击可唤回星盘），系统箭头保持可见；
  - 碎屏退出动画：`T_TOTAL=1.66` 秒，从屏幕中心放射裂纹 → 蓄力定格 → 实时画面碎裂坠落与 3D 翻滚；宿主环境由 `exitShatter` 消息触发，并在结束时回发 `exitShatterDone`；
  - 首次使用引导卡片：3 步（拖动旋转 / 滚轮缩放 / 控制台与托盘），首次启动 1.1 秒后显示，`localStorage` 键 `mj_onboard_done_v2`，`Esc` 或点击关闭；控制台标题栏 `?` 按钮随时重播；
  - 环境适配：独立浏览器直接监听 `pointermove` / `pointerdown` / `pointerup` / `pointercancel`，启用主题星盘自定义光标（含空闲时 `mj-cursor-idle` CSS 静态星盘交还），并提供 `Ctrl+Shift+E` 预览碎屏动画；存在 `window.__XG_ENV__`（宿主环境）时改由 preload 转发，避免重复触发，绝不添加 `mj-custom-cursor` / `mj-cursor-idle` 或使用 `cursor: none`；`#loader` 淡出前始终显示 CSS 主题星盘，加载层淡出后由画布星环接管。

### 安装包（`installer/`）

- `Product.wxs`：WiX 3.14 定义，Version `2.1.1`、ProductCode `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`、UpgradeCode `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`（与 Electron 1.x 一致）。`InstallScope="perUser"`、安装目录 `[LocalAppDataFolder]Programs\秘境星仪`、中文 UI（`WixUI_InstallDir`，2052/936 代码页）、完成页「立即启动」、ARP 图标与信息；`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`，支持从 1.3.1、2.0.0 或 2.1.0 自动升级。
- `shortcuts.xsl`：heat 转换，注入桌面与开始菜单快捷方式，并为子目录补充卸载时的空目录清理。
- `wix/WixUI_zh-CN.wxl`、`wix/WixUI_en-us.wxl`：WiX UI 本地化文件（随仓库提交，缺失时构建脚本会尝试从 WiX 源码仓库下载）。
- 安装前关闭旧进程：`util:CloseApplication` + 早于 `InstallValidate` 执行的内联 JScript 动作 `CloseOldAppEarly`（确保在 MajorUpgrade 卸载旧版之前释放文件）；纯卸载时由 `RemoveRunValueOnUninstall` 清理开机自启值。
- `Setup/Program.cs`、`Setup/setup.manifest`：金色图标 EXE 安装引导程序（WinExe，C# 5，.NET Framework 4.8 自带 `csc.exe` 编译，引用 `System.Windows.Forms` / `System.Drawing`，`/win32icon:assets\icon.ico`），将 `release\秘境星仪-2.1.1-x64.msi` 以资源 `MijingXingyiSetup.EmbeddedMsi` 内嵌。v2.1.1（自 v2.1.0 起）包含 760×476 黑金星轨主题 WinForms 自定义安装向导（环境准备 → 安装选项 → 部署完成、进度引导、Alt+F4 拦截、真实退出码、3010/1641 重启提示），同时完整保留无窗口 CLI 模式（`/quiet` `/qn` `/qb` `/passive` `/norestart` `/s`、`--extract`、`--sha256`、`--help`）。`setup.manifest` 声明 `asInvoker` 且不声明 `dpiAware`。由 `scripts/build-setup.ps1` 构建、`scripts/verify-setup.js` 核验（27 项检查）。

## 前端资源优化

页面视觉与交互未改动，仅对静态资源做离线化与压缩，并为渲染循环加入帧间隔节流：

| 资源 | 优化前 | 优化后 | 说明 |
| --- | --- | --- | --- |
| Tailwind CSS | `vendor/tailwindcss.js`（407,279 字节 Play CDN 运行时） | `vendor/tailwind.css`（14,326 字节） | 预编译静态样式，只包含页面实际用到的类；不再在浏览器端实时生成样式，也没有生产环境警告 |
| Three.js | `three.module.js` 1,304,820 字节 | 684,131 字节（约 −48%） | esbuild 压缩为单文件 ES module |
| Three.js addons | 62,381 字节 | 38,706 字节（约 −38%） | esbuild 压缩（OrbitControls、后处理与着色器） |
| 页面主体 | `index.html` 约 120 KB | 59,742 字节（约 58 KB） | 内联 CSS/JS 压缩，减少请求数；v2.1.1 更新加载层文案并加入 `?` 重播按钮 |
| 运行时特效与引导 | —（v2.0.0 无） | `fx.css` 15,895 字节 + `fx.js` 51,545 字节 | v2.1.1 起：加载排版、鼠标 / 点击特效、主题星盘自定义光标、碎屏退出动画、首次使用引导卡片；独立画布，空闲自动休眠 |
| `app/` 合计 | 2,121,822 字节 | 1,093,415 字节（约 1.04 MB） | 不含构建时复制的 `favicon.ico` |

- **60fps 渲染节流**：`app/index.html` 的渲染循环按 ≥15.5 ms 间隔执行（约 60 fps 封顶，本机实测实际渲染约 54.9 fps），并暴露 `window.__mjRendered` 计数供 `scripts/perf.js` 统计实际渲染帧；在保持拖拽/滚轮交互流畅的前提下降低持续渲染 CPU（2.1.0 历史实测空闲单核 46.73%，旧版 Electron 未节流 172.37%；2.1.1 未改动渲染循环，性能基准沿用 2.1.0；数值随整机负载波动）。
- 字体仍为 Inter 拉丁子集（`app/vendor/fonts/` 下 7 个 woff2 + `inter.css`），中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。
- `assets/icon.ico`（141,957 字节）用于 exe、快捷方式与卸载面板图标；`assets/favicon.ico`（10,831 字节，16/24/32/48 四档）仅作为页面 favicon，构建时复制到 `dist\秘境星仪\app\favicon.ico`。
- 原始 Gemini 导出文件保留在 `docs/original-gemini-export.html` 供对照。

## 从源码构建

### 前置条件

- Windows 10/11 x64。
- 系统自带的 .NET Framework 4.8 编译器：`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（源码使用 C# 5 语法）。**不需要 Node.js、Visual Studio 或 Electron。**
- PowerShell 7（`pwsh`）用于打包 MSI（`scripts/build-msi.ps1` 声明 `#requires -Version 7.0`）；`scripts/build-native.ps1` 兼容 PowerShell 5.1+ 与 PowerShell 7。
- 首次构建需联网：`build-native.ps1` 会自动下载 WebView2 SDK 1.0.4443.33 到 `.cache\webview2\`；`build-msi.ps1` 会自动下载 WiX 3.14.1（含 `WixUtilExtension.dll`）到 `.cache\wix314\`。
- 冒烟测试、性能采样与安装引导程序核验需要 Node.js（冒烟与性能采样需 22+，使用内置 `fetch` 与全局 `WebSocket`，零外部依赖；`verify-setup.js` 仅用 Node 内置模块）；`package.json` 中不再有任何 npm 依赖；重新生成图标需要 Python 3 + Pillow。

构建前请先从托盘退出正在运行的「秘境星仪」，否则 `dist\秘境星仪\` 下的 exe/DLL 被占用无法覆盖，`build-native.ps1` 会检测并报错。

### 构建命令

推荐构建顺序：`build-native.ps1` → `build-msi.ps1` → `build-setup.ps1` → `verify-setup.js`（`build-msi.ps1` 内部会调用 `build-native.ps1`；`build-setup.ps1` 内嵌上一步产出的 MSI）。

```powershell
# 1) 编译原生宿主并暂存产物到 dist\秘境星仪\（exe + 3 个 DLL + app\）
pwsh -NoProfile -File scripts/build-native.ps1

# 2) 打包 MSI（内部会调用 build-native.ps1，再执行 heat / candle / light）
pwsh -NoProfile -File scripts/build-msi.ps1

# 3) 构建 EXE 安装引导程序（内嵌上一步的 MSI，带金色图标与自定义安装向导；可选，发布时推荐）
pwsh -NoProfile -File scripts/build-setup.ps1
pwsh -NoProfile -File scripts/build-setup.ps1 -Msi "release\秘境星仪-2.1.1-x64.msi" -OutFile "release\秘境星仪-2.1.1-x64-安装.exe"   # 可选：覆盖内嵌 MSI / 输出路径

# 4) 核验 EXE 安装引导程序（Node，零外部依赖；不调用 msiexec /i，不改动本机环境）
node scripts/verify-setup.js
node scripts/verify-setup.js --exe "release\秘境星仪-2.1.1-x64-安装.exe" --msi "release\秘境星仪-2.1.1-x64.msi" --app-exe "dist\秘境星仪\秘境星仪.exe"   # 可选：覆盖路径

# 5) 冒烟测试（Node 22+）：启动 dist\秘境星仪\秘境星仪.exe，经 CDP 校验页面加载、画布/WebGL、控制台、特效层、favicon 与截图
node scripts/smoke.js
node scripts/smoke.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333   # 可选：覆盖 exe 路径 / CDP 端口

# 6) 可选：性能采样（Node 22+，约 60 秒；输出 release\perf-native.txt）
node scripts/perf.js
node scripts/perf.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333 --runs 3   # 可选：覆盖 exe 路径 / CDP 端口 / 采样次数（1–10，默认 3）

# 7) 可选：重新生成应用图标（输出 assets\icon.ico 与 build\icon.png）
python scripts/gen-icon.py
```

`verify-setup.js` 零外部依赖（Node 内置模块 + Windows PowerShell 5.1 只读探测），共 27 项检查，版本号从 `package.json` 读取而非硬编码。核验：内嵌 MSI 与 `release\秘境星仪-2.1.1-x64.msi` 字节级一致（`--sha256` + `--extract` 回读哈希与大小）、命令行参数边界（`--help` exit 0 且输出包含标题/版本/用法、未知参数或 `--extract` 缺目录 exit 2）、PE 内嵌图标为纯金色且与 `秘境星仪.exe` 逐像素一致、资源管理器展示图标（`SHGetFileInfo`）金色占主导（同步文件夹可能叠加蓝色角标，仅记录像素数）、`.msi` 仍为系统通用蓝色图标（记录现状，说明为何提供 EXE 引导程序）、版本信息（ProductName / FileVersion / OriginalFilename / CompanyName）、PE 子系统为 Windows GUI、程序集引用含 `System.Windows.Forms` / `System.Drawing`、清单为 `asInvoker` 且不声明 `dpiAware`、`build-setup.ps1` 已加入 WinForms/Drawing 引用、无残留进程与临时目录 `%TEMP%\MijingXingyiSetup-*`。成功输出 `SETUP_VERIFY_OK`、失败输出 `SETUP_VERIFY_FAILED`（exit 0 / 1）。脚本不会调用 `msiexec /i`，不实际安装。

冒烟测试成功输出 `SMOKE_OK`、失败输出 `SMOKE_FAILED`（exit 0 / 1），共 21 项必需检查（2.1.0 引入 `fxApiOk`、`fxCanvasOk`（`#mj-fx-canvas` 的 `pointer-events:none`）、`fxCanvasCountOk`（页面 canvas 数 === 2）；v2.1.1 新增 `fxCursorThemeOk` 与 `fxCursorHostNoHideOk`：前者采用自适应主题探测——读取初始 `--mj-cursor` / `--mj-cursor-pointer` 并解码颜色识别初始主题 key，动态选择与初始不同的目标主题切换并校验两变量色值变化，再恢复初始主题并严格比较恢复后的两个变量与初始值逐字节一致（`restoredMatchesInitial`），不再硬编码具体主题（v2.1.1 实测 `initialThemeKey=obsidianGold → celestialSilver`、`restoredMatchesInitial=true`）；主流程兜底也会恢复到初始主题；后者在宿主模式下调用 `onCursor(x, y, true, true)` 前后及复位后均无 `mj-custom-cursor` 类、`html` / `body` 计算 `cursor` 不为 `none`（v2.1.1 实测 `fxCursorHostNoHideOk=true`）），截图固定保存到 `release\smoke-preview-native.png`。两项光标探测安排在截图之后，额外耗时约 0.5–0.7 秒。脚本运行前若检测到已有「秘境星仪」宿主或本次用户数据目录关联的 `msedgewebview2` 残留会报错退出（exit 1），不会结束其他进程；结束时只清理本次启动的进程树，并校验无残留。性能采样成功输出 `PERF_OK`、失败输出 `PERF_FAILED`，报告写入 `release\perf-native.txt`（冷启动、空闲内存/CPU、渲染帧率（实际渲染帧，60 fps 封顶下约 55 fps）、产物大小）；v2.1.1 起基线注记更新为 `dist\秘境星仪\` 30 个文件、2,444,230 字节，宿主 exe 392,704 字节；若存在 `release\win-unpacked` 会附带旧版 Electron 对照。

也可以使用 `package.json` 中的脚本别名（需已安装 Node.js 22+ / npm）：`npm run build:native`、`npm run build:msi`、`npm run smoke`、`npm run perf`、`npm run icon`（EXE 安装引导程序与核验脚本暂无 npm 别名，直接使用上述 `pwsh` / `node` 命令）。

`build-msi.ps1` 支持两个参数：

- `-SkipNative`：跳过 `build-native.ps1`，直接打包现有的 `dist\秘境星仪\`。
- `-SourceDir <目录>`：直接指定待打包目录（不调用原生构建）。

`build-setup.ps1` 支持两个参数：

- `-Msi <MSI 路径>`：要内嵌的 MSI，默认 `release\秘境星仪-2.1.1-x64.msi`。
- `-OutFile <EXE 路径>`：输出文件，默认 `release\秘境星仪-2.1.1-x64-安装.exe`。

### 产物位置

- 原生宿主暂存目录：`dist\秘境星仪\`（2.1.1 实测 30 个文件、2,444,230 字节，宿主 exe 392,704 字节）
  - `秘境星仪.exe`、`Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`
  - `app\`（`app/` 的完整副本 + `favicon.ico`，含 `fx.css`、`fx.js`）
- 安装包：`release\秘境星仪-2.1.1-x64.msi`（脚本会打印大小与 SHA256；每次重新打包哈希可能变化）
- EXE 安装引导程序：`release\秘境星仪-2.1.1-x64-安装.exe`（内嵌同一份 MSI；脚本会打印 EXE 大小与 SHA256、内嵌 MSI 的 SHA256；每次重新打包哈希可能变化）
- 冒烟测试截图：`release\smoke-preview-native.png`
- 性能采样报告：`release\perf-native.txt`（由 `scripts/perf.js` 生成；含旧版对照时需存在 `release\win-unpacked\`）

## 目录结构

```text
app/                          Three.js 壁纸页面（离线化、压缩后的静态资源）
  index.html                  页面主体（内联压缩 CSS/JS，约 58 KB）
  fx.css                      启动加载排版、特效画布、引导卡片、主题变量与自定义星盘光标样式
  fx.js                       运行时鼠标/点击特效、主题星盘光标、碎屏退出动画、首次使用引导卡片
  vendor/
    tailwind.css              预编译 Tailwind 静态样式（约 14 KB）
    three/                    three.js 0.169.0 压缩版（module + addons）与 LICENSE
    fonts/                    Inter 字体（woff2 子集 + inter.css）
assets/
  icon.ico                    应用图标（exe、快捷方式、ARP）
  favicon.ico                 页面 favicon（轻量四档尺寸）
native/                       C# 原生宿主源码（.NET Framework 4.8，C# 5）
  Program.cs                  入口：日志、DPI、单实例、WebView2 运行时检查
  HostContext.cs              控制器：托盘、自启、显示/会话事件、重建调度、碎屏退出握手
  WallpaperForm.cs            WinForms 窗体 + WebView2 环境与安全设置
  WallpaperHost.cs            桌面壁纸层拓扑探测、挂载、自检
  InputForwarder.cs           桌面层鼠标输入转发（CDP）+ cursor（含 interactive）/clickEffect 特效消息
  WheelHook.cs                全局滚轮钩子（WH_MOUSE_LL）
  NativeMethods.cs            Win32 P/Invoke 声明
  Log.cs                      宿主日志
  app.manifest                DPI 感知与兼容性清单（2.1.1.0）
  web/preload.js              注入页面：控制台状态机、引导卡片 hitRects、特效/退出消息转发
installer/
  Product.wxs                 WiX 3.14 安装包定义（v2.1.1）
  shortcuts.xsl               heat 转换：桌面/开始菜单快捷方式与空目录清理
  wix/                        WiX UI 本地化（WixUI_zh-CN.wxl、WixUI_en-us.wxl）
  Setup/Program.cs            金色图标 EXE 安装引导程序（自定义安装向导 + CLI，内嵌 MSI）
  Setup/setup.manifest        安装引导程序的清单（asInvoker，不声明 dpiAware）
scripts/
  build-native.ps1            用系统 csc.exe 编译宿主并暂存 dist\秘境星仪\
  build-msi.ps1              调用原生构建 + WiX heat/candle/light 生成 MSI
  build-setup.ps1             编译 installer/Setup 为 EXE 安装引导程序并内嵌 MSI
  verify-setup.js             Node 核验 EXE 安装引导程序（27 项：内嵌 MSI 一致性、参数、图标、版本/PE/清单/程序集、残留）
  smoke.js                    Node 冒烟测试（启动 dist exe 经 CDP 校验，21 项必需检查，含主题星盘光标与宿主不隐藏系统指针探测）
  perf.js                     Node 性能采样（冷启动、内存/CPU、渲染帧率（实际渲染帧）、产物大小；输出 release/perf-native.txt）
  gen-icon.py                 程序化生成黑金浑天仪图标（assets/icon.ico、build/icon.png）
build/icon.png                图标 512x512 母版
release/                      发布与测试产物（已忽略，不入库）：MSI、安装 EXE、smoke 截图、perf-native.txt 等
docs/
  native-refactor-spec.md     v2.0.0 原生重构规格 + v2.1.0（历史）/ v2.1.1 更新记录
  screenshots/                效果截图
  original-gemini-export.html 原始 Gemini Canvas 导出文件
package.json                  项目元数据与构建脚本入口（version 2.1.1）
```

构建缓存与产物目录（`.cache/`、`dist/`、`release/`、`installer/obj/` 等）已在 `.gitignore` 中忽略。

## 常见问题

**启动时提示需要 Microsoft Edge WebView2 运行时？**

Windows 11 与绝大多数 Windows 10 已自带 WebView2 Runtime。若系统缺失（常见于精简版系统），程序会弹窗询问是否打开 Microsoft 官方下载页；也可手动访问 <https://developer.microsoft.com/microsoft-edge/webview2/> 安装 Evergreen Bootstrapper，完成后重新启动「秘境星仪」。极少数未更新的 Windows 10 还需确认已安装 .NET Framework 4.8。

**下载页有 `-安装.exe` 和 `.msi`，应该用哪个？**

两者内容等价：EXE 安装引导程序内嵌同一份 MSI。推荐使用 EXE——带金色应用图标，双击进入**自定义安装向导**（环境准备 → 安装选项 → 部署完成）；`.msi` 适合命令行或批量分发（`msiexec /i`）。可用 `node scripts/verify-setup.js` 或 `秘境星仪-2.1.1-x64-安装.exe --sha256` 核对内嵌 MSI 与 `.msi` 的 SHA256 是否一致。

**如何静默安装、批量部署或指定安装选项？**

- `秘境星仪-2.1.1-x64-安装.exe /quiet /norestart`：全程无界面，以 `msiexec /qn /norestart` 安装。
- `... /passive /norestart`：显示 MSI 进度条，无需交互。
- 直接 `msiexec /i 秘境星仪-2.1.1-x64.msi /qn /norestart` 也可（不经过引导程序）。
- 脚本中请检查退出码：`0` 成功；`3010` / `1641` 表示安装或卸载成功但需重启；其余非 0 为失败（如 `1602` 用户取消）。完整参数见上方「EXE 安装引导程序」。

**安装或运行时 SmartScreen 提示「未知发布者」？**

安装包（EXE 引导程序与 MSI）和主程序 exe 均未做代码签名，属预期行为。点击「更多信息 → 仍要运行」即可。

**桌面/开始菜单没有出现快捷方式，或勾选「开机自启」后不生效？**

部分安全软件（如 360）可能拦截未签名程序创建快捷方式或写入启动项。请在安全软件中放行后重新运行 MSI 进行修复，或在托盘菜单中确认「开机自启」的实际勾选状态（菜单每次打开都会按注册表实际值回显）。

**控制台不出现，或拖拽/滚轮没有反应？**

- 仅铺设主显示器，控制台热区在屏幕右下角（底部任务栏区域内不触发）。
- 拖拽与滚轮只在**桌面空白层**生效；在任务栏、其他应用窗口、控制台面板上操作不会传递到壁纸。
- 在桌面空白处拖拽时出现系统原生的拖拽选框属正常现象（`Progman` 子窗口固有行为），不影响旋转。
- 页面异常时可通过托盘菜单 →「重新加载」重载页面；仍异常请查看日志。

**控制台的「全屏」「导出」按钮在壁纸层中表现如何？**

以原页面逻辑与 WebView2 的行为为准；壁纸窗口位于桌面图标下方，不会进入前台任务栏。

**首次启动的引导卡片误关了，或想再看一次？**

点击控制台上的 `?` 按钮即可随时重播三步引导。引导只在首次启动（或按 `?`）时出现，是否已看过记录在页面 `localStorage` 的 `mj_onboard_done_v2` 键中；清除 WebView2 用户数据目录（`%LOCALAPPDATA%\MijingXingyi\WebView2`）可恢复「首次启动」状态。

**退出时没有看到碎屏动画？**

动画仅在托盘菜单「退出」时播放；页面需在约 3 秒内回传 `exitShatterDone`，否则宿主兜底直接退出，不会卡住。页面不可用或刚启动加载时退出，同样是直接退出。浏览器预览时可按 `Ctrl+Shift+E` 单独预览碎屏效果。

**安装完成后提示需要重启？**

安装或卸载成功但返回 `3010` / `1641` 时，引导程序会提示重启以完成文件替换；重启前可继续正常使用。这与安装失败（其他非 0 退出码）不同。

**字体/中文显示？**

Inter 字体仅包含拉丁子集，中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。

**日志与用户数据在哪里？如何清理？**

- 日志：`%LOCALAPPDATA%\MijingXingyi\host.log`（超过 512 KB 自动截断重写）。
- WebView2 用户数据：`%LOCALAPPDATA%\MijingXingyi\WebView2`。
- 卸载时安装目录、快捷方式、`HKCU\Software\MijingXingyi` 与自启值会清理，但上述用户数据目录会保留；如需彻底清理，退出程序后手动删除 `%LOCALAPPDATA%\MijingXingyi` 即可。

**构建时提示「秘境星仪正在运行」？**

构建脚本会检测同名进程。请先从托盘菜单退出，再重新执行构建。

## 版本历史

### 2.1.1（当前版本）

- **主题星盘自定义光标（独立浏览器预览）**：`app/fx.css` 新增 `--mj-cursor` / `--mj-cursor-pointer`（默认黑曜鎏金 32×32 星盘 SVG data-URI，热点 16 16），`app/fx.js` 的 `buildCursorSVG(palette, isPointer)` 按主题 accent / secondary 实时生成并写入变量。独立浏览器预览（无 `window.__XG_ENV__`）启用 `html.mj-custom-cursor` 自绘星盘光标：基础区域 `cursor: none`，按四套主题以 data-URI SVG 星盘作为指针，交互控件使用 `var(--mj-cursor-pointer)`（星盘指针态），文本输入保留 `text`，`#loader` 始终显示 CSS 主题星盘；指针静止约 3.6 秒时由 `html.mj-cursor-idle` 交还 CSS 静态主题星盘（指针不消失），再次移动 / 按下时先将画布星环 alpha 抬至 ≥0.85 再移除 idle 类，二者短暂交叠、无无指针空窗。恢复系统指针的路径覆盖 `pointerleave` / `mouseleave` / `visibilitychange` / `pagehide` / `beforeunload` / 窗口 `blur`、拖拽出窗松手（`pointerup` / `pointercancel`）及碎屏退出（`isExiting` 守卫 + `body.mj-exiting` 兜底 `cursor: auto` 与 `pointer-events: none`）。
- **宿主模式星盘叠加（不隐藏系统指针）**：原生宿主（桌面壁纸常驻层）绝不隐藏或替换系统指针；仅当 `cursor.interactive`（指针位于桌面层且命中 `panel.HitRects` 交互区）时在 `#mj-fx-canvas` 叠加 30 px 主题星盘图形，并在交互命中区内跳过空闲淡出使星盘常驻，点击可唤回星盘；离开命中区后恢复空闲淡出与休眠。native 侧无任何系统光标隐藏 API（`ShowCursor` / `SetSystemCursor` / `SetCursor` / `WM_SETCURSOR` / `LoadCursor`）。`InputForwarder` 的 `cursor` 消息新增 `interactive` 字段，`preload.js` 以四参数转发 `onCursor(x, y, inside, interactive)`。
- **冒烟检查扩至 21 项**：新增 `fxCursorThemeOk`（动态识别初始主题 → 切换不同主题 → 恢复初始主题并逐字节比对，实测 `initialThemeKey=obsidianGold → celestialSilver`、`restoredMatchesInitial=true`）与 `fxCursorHostNoHideOk`（宿主模式无 `mj-custom-cursor` 类、计算 `cursor` 不为 `none`，实测 `true`）。
- **版本与产物**：`package.json` `version`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup/setup.manifest`、`installer/Setup/Program.cs`（AssemblyVersion / FileVersion，Setup exe 实测 FileVersion / ProductVersion 2.1.1.0，OriginalFilename `秘境星仪-2.1.1-x64-安装.exe`）、`installer/Product.wxs` `Version="2.1.1"`、`scripts/build-msi.ps1` 与 `scripts/build-setup.ps1` 的 `$productVersion` 统一升至 2.1.1 / 2.1.1.0。新 `ProductCode` 为 `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），MajorUpgrade 支持从 1.x / 2.0.0 / 2.1.0 直接升级（2.1.0 ProductCode 历史值为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`）。交付物：`release\秘境星仪-2.1.1-x64.msi`（1,511,424 字节，约 1.44 MB，SHA256 `045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA`）与 `release\秘境星仪-2.1.1-x64-安装.exe`（1,688,576 字节，约 1.61 MB，SHA256 `D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9`，内嵌同一份 MSI）；`dist\秘境星仪\` 30 个文件共 2,444,230 字节（约 2.33 MB），宿主 exe 392,704 字节。GitHub Release v2.1.1 资产命名为 `MijingXingyi-2.1.1-x64-Setup.exe`、`MijingXingyi-2.1.1-x64.msi`、`SHA256SUMS.txt`。
- **验证结论**：原生构建 `BUILD_OK`；`node scripts\verify-setup.js` 27 项 `SETUP_VERIFY_OK`；`node scripts\smoke.js` 21 项必需检查 `SMOKE_OK`；`node scripts\perf.js` `PERF_OK`（渲染循环未改动，性能与 2.1.0 基本持平，历史实测数据保留为 2.1.0 基准）。
- 本版本包含 2.1.0 引入的全部特性（见下条历史记录）：首次使用引导卡片、运行时视觉特效、碎屏退出动画、启动加载优化、自定义安装向导。

### 2.1.0（历史版本，已由 2.1.1 取代）

- **首次启动引导卡片**：新增三步引导（`#mj-onboard`，启动后约 1.1 s 出现），说明旋转/缩放、控制台与托盘；支持点击遮罩、`Esc` 或「知道了」关闭，适配四套主题色；已读状态记于 `localStorage` 键 `mj_onboard_done_v2`，控制台 `?` 按钮（`#btn-guide`）可随时重播。
- **运行时视觉特效**：新增 `app/fx.js` 与 `app/fx.css`，覆盖式画布 `#mj-fx-canvas`（`z-index: 35`、`pointer-events: none`）绘制鼠标拖尾、微准星、点击涟漪/粒子、控制台按钮高亮与 `?` 按钮提示；30 fps 节流（`RUNTIME_FRAME_MS=31`）、DPR 上限 1.5，空闲约 3.6 s 后渐隐并停止 rAF 休眠，不增加常态 CPU 负担。
- **碎屏退出动画**：托盘「退出」改为两阶段握手——宿主下发 `exitShatter`，页面播放约 1.66 s 的玻璃碎裂动画后回传 `exitShatterDone`，宿主收到即退出；页面不可用或 3 s 超时由宿主兜底直接退出。浏览器预览中按 `Ctrl+Shift+E` 可单独预览该动画。
- **启动加载优化**：页面出现前显示「秘境星仪 / 正在唤醒神圣几何法阵...」加载排版，并提前建立 WebView2 预热；本机冷启动就绪平均 1.64 s（n=3，旧版 Electron 2.87 s；数值随整机负载波动），宿主 spawn→目标平均 865 ms（旧版 Electron 788 ms）。
- **自定义安装向导**：EXE 安装引导程序改为 760×476 自绘向导（环境准备 → 安装选项 → 部署完成），提供「安装完成后立即启动 秘境星仪」与「快速静默安装（使用当前引导界面进度条）」两个选项，实时展示安装进度与真实退出码提示（0 / 3010 / 1641 / 1602）；安装过程中拦截 Alt+F4；原有 CLI 参数（`/quiet`、`/passive`、`/norestart`、`--extract`、`--sha256`、`--help`）保持不变；清单改为 `asInvoker` 且不声明 `dpiAware`，保证画面清晰。
- **性能继续下降**：空闲 CPU 单核约 46.7%（旧版 Electron 172.4%），宿主自身 WorkingSet 47.3 MiB，渲染 54.9 fps（165 帧 / 3005.8 ms，rAF 侧 497 次），交互时不再全速空转。详见「性能实测（2.1.0 基准，2.1.1 沿用）」。数值随整机负载波动。
- **版本与产物**：`package.json`、宿主、安装引导程序与 MSI 统一升至 2.1.0，新 `ProductCode` 为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），支持从 v1.x / v2.0.0 直接升级。交付物：`release\秘境星仪-2.1.0-x64.msi`（1,503,232 字节，约 1.43 MB）与 `release\秘境星仪-2.1.0-x64-安装.exe`（1,680,384 字节，约 1.60 MB）；`dist\秘境星仪\` 30 个文件共 2,424,507 字节（2.31 MB），宿主 exe 392,704 字节。

### 2.0.0（历史版本，已由 2.1.1 取代）

- **架构重构**：由 Electron 改为 C#（.NET Framework 4.8）WinForms 原生宿主 + 系统 WebView2 运行时；不再依赖 Node.js / Electron，移除旧 `electron/` 目录与 `scripts/afterPack.js`。
- **体积大幅下降（v2.0.0 历史值，已由 2.1.1 取代）**：MSI 由 112,058,368 字节（约 106.9 MB）降至 1,490,944 字节（约 1.42 MB）；宿主 exe 387,072 字节，`dist\秘境星仪\` 全部 28 个文件合计 2,370,695 字节（2.26 MB）。
- **性能实测（本机，v2.0.0 历史基线）**：相比旧版 Electron，冷启动就绪约 0.95 s（旧版约 2.07 s），空闲 CPU 单核 60.57%（旧版 137.92%；多次采样原生约 35%–61%、旧版约 126%–138%），页面渲染帧率约 54 fps（60 fps 封顶下的实际渲染帧；旧版未节流 rAF 约 90 fps）；宿主自身 WorkingSet 47.4 MiB（旧版 149.1 MiB），页面子进程内存与旧版接近（进程树总计约 1098.5 MiB 对 1204.9 MiB，Private 863.5 MiB 对 1052.4 MiB）。当前 2.1.1 性能沿用 2.1.0 实测基准，见上方「性能实测（2.1.0 基准，2.1.1 沿用）」。
- **渲染节流**：页面渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶），降低动态壁纸持续渲染的 CPU 占用，交互仍保持流畅。
- **功能对齐旧版**：桌面壁纸层挂载与自检、拖拽旋转、滚轮缩放、右下角控制台自动淡隐/悬停浮现、点击折叠、托盘菜单（开机自启/重新加载/退出）、单实例气泡、锁屏暂停、显示设置变化重挂载、日志。
- **安装体验（v2.0.0 历史，2.1.0 起已改为自绘向导，2.1.1 沿用）**：当前用户级安装（`perUser`，无需管理员）、中文向导、安装目录 `%LOCALAPPDATA%\Programs\秘境星仪`、桌面/开始菜单快捷方式、完成页「立即启动」；沿用 `UpgradeCode` 支持从 Electron 1.x 自动升级；安装/升级前自动关闭运行中的旧进程；纯卸载清理安装目录、快捷方式、注册表项与自启值，升级时保留开机自启设置；用户数据目录升级/卸载均保留。新增**金色图标 EXE 安装引导程序** `release\秘境星仪-2.0.0-x64-安装.exe`（1,644,032 字节，v2.0.0 历史），内嵌同一份 MSI，解决 Windows 资源管理器对 `.msi` 固定显示系统通用图标的问题；支持 `/quiet`、`/passive`、`/norestart`、`--extract <目录>`、`--sha256`、`--help`，双击释放内嵌 MSI 到临时目录调用 `msiexec /i` 并在结束后清理。
- **前端资源优化**：Tailwind Play CDN 运行时（407,279 字节）替换为预编译静态 `tailwind.css`（14,326 字节）；Three.js 与 addons 经 esbuild 压缩；`index.html` 内联压缩至 59,279 字节；`app/` 合计约 1.0 MB。新增轻量页面 favicon（`assets/favicon.ico`）。
- **构建链**：系统自带 `csc.exe` 编译 + 脚本自动获取 WebView2 SDK 与 WiX 3.14.1；`scripts/build-msi.ps1` 使用 PowerShell 7 完成 heat/candle/light 打包；构建顺序 `build-native.ps1` → `build-msi.ps1` → `build-setup.ps1`（生成 EXE 安装引导程序），并由 `scripts/verify-setup.js` 核验内嵌 MSI 一致性、图标、版本信息与参数边界。

### 1.x 简要历史（Electron 版）

- **1.0.0 – 1.2.0**：Electron 桌面版早期迭代。
- **1.3.0**：更名为「秘境星仪」，代码迁至公开仓库并发布 v1.3.0 Release。
- **1.3.1**：全新黑金浑天仪图标；安装包由 129.2 MB 降至 112.1 MB（仅保留 `zh-CN` / `en-US` 语言包、移除 `dxcompiler.dll`、MSI 启用 LZX 高压缩）；未单独发布 Release。

## 许可证

- 本项目以 **MIT** 许可发布（见 `package.json` 的 `license` 字段）。
- 内置 three.js 采用 MIT 许可，许可全文见 `app/vendor/three/LICENSE`；Inter 字体、Tailwind CSS 等第三方资源遵循各自原始许可。

## 相关文档

- `docs/native-refactor-spec.md`：v2.0.0 原生重构规格与协作契约（状态：已完成，正文保留为历史），并附 v2.1.0 更新记录（历史）与 v2.1.1 更新记录（版本号清单、ProductCode、主题星盘自定义光标双模式、interactive 协议、smoke 21 项、构建核验与产物清单），记录宿主行为、输入转发、托盘自启、构建与打包约定。
- `docs/original-gemini-export.html`：重构前的原始 Gemini Canvas 导出文件。
- `docs/screenshots/`：效果截图。
- `release\perf-native.txt`：执行 `node scripts/perf.js` 生成的性能采样报告（构建产物，不入库）。
