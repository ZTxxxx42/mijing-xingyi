# 秘境星仪 · 3D 动态桌面壁纸

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（Three.js 单页应用）离线化，并封装为 Windows x64 原生桌面应用与 MSI 安装包。启动后以**桌面壁纸模式**运行：铺满主屏、位于桌面图标下方、不占任务栏、不进 Alt-Tab，类似 Wallpaper Engine。

v2.0.0 起，应用已从 Electron 全面重构为**极小的 C# 原生宿主（.NET Framework 4.8）+ 系统 WebView2 运行时**。当前已发布版本为 **v2.3.0**，其 MSI 安装包约 1.50 MB（另有内嵌同一 MSI、带金色应用图标与黑金星轨自定义安装向导的 EXE 安装引导程序约 1.67 MB），不再随包分发整套 Chromium/Node.js，也不需要 Node.js 或 Visual Studio 才能构建。v2.3.0 引入**自动更新与更新提示**：后台检查 GitHub Releases 最新版本，发现新版本后在控制台更新区、更新横幅与托盘菜单 / 气泡提示，可一键下载 `MijingXingyi-<ver>-x64.msi` 并以 `SHA256SUMS.txt` 校验后静默安装；同时沿用 v2.2.0「黑曜鎏金」整体打磨：黑曜鎏金系统光标（桌面端可开关、退出自动恢复）、构图与光影重构、金尘 / 呼吸 / 3D 视差与暗角、低占用与前台全屏自动暂停、碎屏动画润色，以及首次使用引导卡片、主题色鼠标光轨 / 微准星与点击特效、主题星盘自定义光标（独立浏览器预览自绘星盘光标 + 宿主交互命中区星盘叠加）、碎屏退出动画与自绘安装向导。

> **v2.3.0（自动更新与更新提示，当前已发布版本）**：MSI 约 1.50 MB、EXE 安装引导程序约 1.67 MB，均已重新打包并发布；新 ProductCode `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`，支持从 v1.x / 2.0.0 / 2.1.0 / 2.1.1 / 2.2.0 直接升级（v2.2.0 ProductCode 历史值 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`）。v2.3.0 取代 v2.2.0：v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面。下载与安装请以 v2.3.0 及 GitHub Releases 为准。

- 仓库：<https://github.com/ZTxxxx42/mijing-xingyi>
- 发布页：<https://github.com/ZTxxxx42/mijing-xingyi/releases>

## 效果截图

页面与控制台沿用 1.x 的同一套 Three.js 页面（v2.3.0 在控制台内新增更新区；v2.2.0「黑曜鎏金」对构图、光影、金尘视差与特效做了整体打磨），以下为仓库存档截图：

![控制台浮现](docs/screenshots/console-preview.png)

- `docs/screenshots/console-preview.png`：右下角控制台浮现
- `docs/screenshots/drag-before.png` / `drag-after.png`：拖拽旋转前后
- `docs/screenshots/wheel-in.png` / `wheel-out.png`：滚轮放大 / 缩小

## 功能特性

- **桌面壁纸层**：窗口挂载在桌面图标之下、系统壁纸之上，桌面图标可正常点击、双击、右键；不占任务栏、不进 Alt-Tab。
- **展示与交互合一**：
  - 桌面空白处按住左键拖动：旋转球体与环，切换观察角度；
  - 桌面空白处滚动滚轮：向上放大、向下缩小；
  - 屏幕右下角「秘境星仪控制台」：启动后显示约 4 秒自动淡出，鼠标移到右下角缓慢浮现，移开约 1.8 秒淡出；面板提供 4 套主题、圆环数量、旋转速度、辉光强度、星云与星尘浓度、神秘能量强度、桌面端开关「低占用」与「鎏金光标」、更新区（显示当前版本、检查更新与「立即更新 / 重试」按钮），以及暂停 / 复位 / 全屏 / 导出；标题栏 `?` 按钮可随时重播新手引导。
- **首次启动引导卡片**：首次启动约 1.1 秒后底部浮现 3 步引导（拖动旋转 · 探索星仪 / 滚轮缩放 · 四境流光 / 控制台与系统托盘），支持上一步 / 下一步 / 跳过，`Esc` 或点击关闭；已读状态记录在 `localStorage` 键 `mj_onboard_done_v2`；配色随当前主题（金 / 银青 / 翠 / 紫）变化；在宿主的壁纸层中卡片按钮同样可点击。
- **黑曜鎏金系统光标（桌面端）**：桌面模式下默认将系统箭头与手型指针替换为内嵌的鎏金 `.cur` 光标（32 / 48 / 64 三档，箭头热区 `(0,0)`，手型热区按档位精确对齐食指尖端）；控制台「鎏金光标」按钮或托盘菜单「黑曜鎏金系统光标」可实时开关，设置持久化到 `%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`（缺失时默认开启）。退出、碎屏退出、崩溃 / 关机等路径自动还原系统默认指针方案；若因异常中断残留自定义指针，可运行 `秘境星仪.exe --restore-cursors` 一键恢复。独立浏览器预览不替换系统指针（仍使用自绘星盘光标）。
- **构图与光影**：默认构图略偏右并轻微上移（`centerXRatio 0.55`、`centerYOffsetRatio 0.02`、外圈缩放 `outerScale 0.93`），可通过 `window.__MJ_CONFIG__` 在加载前微调；修正泛光 `UnrealBloomPass` 构造参数顺序（`radius 0.62`、`threshold 0.72`）、曝光 `1.04`；四主题金属层级细化（黑曜金为香槟金 → 鎏金 → 暗铜渐变）、环与球体贴图新增细刻度 / 倒角 / 蚀刻线、球体双层菲涅尔、天空金雾与全屏暗角 `#mj-vignette`。
- **氛围动态与 3D 视差**：星点 1500 + 远景金尘 150 + 近景金尘 120（自定义 `ShaderMaterial`），环 / 全息环 / 法阵按 9–16 秒周期错相呼吸；鼠标位置驱动球环、蓝图、星云、金尘、光晕与法阵的轻微 3D 视差（帧率无关阻尼）。
- **运行时视觉特效**：主题色自适应鼠标星尘光轨、旋转星盘微准星与点击波纹 / 符文环 / 星火 / 晶屑；仅作用于桌面层，使用独立全屏画布 `#mj-fx-canvas`（`pointer-events: none`，不拦截任何输入）。运行时约 30 fps 节流、DPR 上限 1.5；光标停止移动后光轨约 1 秒内散尽，静置约 3.6 秒后微准星淡出，特效 rAF 循环自动休眠，空闲零额外绘制开销；前台全屏应用且开启「低占用」时自动暂停特效更新与绘制。光标行为因运行环境而异：独立浏览器预览时启用随主题换色的自绘星盘光标（可交互元素显示星盘指针态，文本输入保留系统文本光标）；指针静止约 3.6 秒时先切回 CSS 静态主题星盘（`html.mj-cursor-idle`，指针不消失）再淡出画布星环并休眠，再次移动 / 按下时先抬升画布星环透明度再移除 idle 类，两者短暂交叠、无无指针空窗；`#loader` 始终显示 CSS 主题星盘，加载层淡出后由画布星环接管。桌面壁纸宿主模式下不隐藏系统指针，仅在控制台 / `#btn-toggle-ui` / 引导卡片等交互命中区于画布上叠加 28 px 主题星盘图形，交互命中区内跳过空闲淡出使星盘常驻，离开命中区后恢复空闲淡出与休眠，点击也会刷新活动时间并唤回星盘；系统箭头 / 手型本身可由「黑曜鎏金系统光标」替换。
- **低占用与全屏自动暂停**：控制台「低占用」按钮默认开启（关闭时 `html` 带 `mj-power-off` 类）；当宿主检测到**前台全屏应用**（非本进程、非桌面 / 任务栏等 shell 窗口，窗口矩形覆盖所在显示器）时，自动暂停 3D 渲染与运行时特效，退出全屏或切回桌面后自动恢复（重置时钟基准，无时间跳变）；手动「暂停」按钮独立生效。
- **碎屏退出动画**：托管退出（托盘菜单 → 退出）时播放约 1.66 秒玻璃碎裂转场后退出：放射状裂纹（0.38 s）→ 短暂蓄力（至 0.56 s）→ 画面碎裂坠落淡出；宿主设 3000 ms 兜底定时器，页面侧另有 2400 ms 看门狗，页面无响应时仍会强制完成退出；`exitShatterDone` 仅单次回发。独立浏览器中按 `Ctrl+Shift+E` 可预览该动画（不会退出宿主，约 650 ms 后清理退出态）。
- **启动加载优化**：加载层标题「秘境星仪」、副标题「正在唤醒神圣几何法阵...」，圆环与标题间距收紧，视觉更紧凑。
- **自定义安装向导**：双击安装 EXE 进入黑金星轨主题 WinForms 向导（760×476、圆角无边框、可拖动），依次完成「环境准备 → 安装选项 → 部署完成」；可选择「安装完成后立即启动 秘境星仪」与「快速静默安装（使用当前引导界面进度条）」，内嵌 MSI 安装进度与完成页上手指引；安装中拦截 Alt+F4，需要重启（退出码 3010/1641）时提示重启且不自动启动应用。
- **自动更新与更新提示**：后台单线程 `UpdateManager` 检查 GitHub Releases 最新版本（默认启动 20 秒后首次检查，之后每 24 小时一次；`autoCheck` 默认开启），仅接受 HTTPS 的 GitHub 官方域名与纯三段 semver 版本号，严格比较版本以防降级。发现更新后，控制台更新区、右下角更新横幅与托盘菜单 / 气泡会同步提示，并自动下载 `MijingXingyi-<ver>-x64.msi`、用 `SHA256SUMS.txt` 校验（校验失败自动删除本次下载并保留错误提示，可点「重试」重新下载）；下载与校验完成后点击「立即更新」安装（下载期间点击「立即更新」会预约在就绪后安装）。`autoInstall` 默认关闭，开启后下载就绪自动安装。安装前恢复系统光标并优雅退出（播放碎屏动画），由独立守候进程等待 `msiexec /qn /norestart` 完成后重新启动应用。更新设置保存在 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt`，安装包与校验文件存放在 `%LOCALAPPDATA%\MijingXingyi\updates\`；无网络或检查失败时静默处理，不影响壁纸正常使用。
- **系统托盘**：单击或右键弹出菜单——开机自启（默认关闭，按注册表实际状态回显）、黑曜鎏金系统光标（按当前状态勾选）、「检查更新」「自动检查更新」「自动安装更新」开关、重新加载、退出；发现更新时在「黑曜鎏金系统光标」与「检查更新」之间动态出现更新项（如「发现新版本 vX，点击安装更新」「更新 vX 失败，点击重试」，检查中 / 下载中 / 正在安装时显示状态并禁用）。
- **单实例**：重复启动时不会开第二个进程，已有实例弹出托盘气泡提示。
- **稳定的桌面生命周期**：每 4 秒自检壁纸层挂载状态并自动重挂载；每 800 ms 检测前台全屏应用；锁屏时暂停输入与渲染（并暂停全屏检测），解锁后恢复；显示设置变化（分辨率、缩放等）自动重挂载并更新页面尺寸。
- **60fps 渲染节流**：渲染循环按 ≥15.5 ms 间隔执行（约 60 fps 封顶），降低动态壁纸常驻渲染的 CPU 占用，拖拽与滚轮交互仍保持流畅；特效层在空闲时自动休眠，前台全屏应用且开启低占用时自动暂停渲染，不增加持续开销。
- **完全离线可用**：Three.js、Tailwind 样式、Inter 字体均为本地资源，壁纸运行时无需联网（WebView2 运行时本身由系统提供）；自动更新检查在后台静默进行，无网络时静默失败、不影响壁纸使用，也可在托盘关闭自动检查。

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
| `release\秘境星仪-2.3.0-x64-安装.exe`（推荐） | **1,754,112 字节（约 1.67 MB）** | 带金色应用图标的安装引导程序，双击显示黑金星轨自定义安装向导；详见下文「EXE 安装引导程序」 |
| `release\秘境星仪-2.3.0-x64.msi` | **1,576,960 字节（约 1.50 MB）**（旧版 Electron v1.3.1 为 112,058,368 字节，约 106.9 MB） | 标准 MSI 安装包；Windows 资源管理器对其固定显示系统通用图标 |

- MSI SHA256（最终构建）：`d265c65ad518802424ecd5bb9ca001c06226d0a5446ee0c4bc389cd07a5f3f02`
- 安装 EXE SHA256（最终构建）：`72a9c416117dc5287fb45c6f4e5660f56ed3b411c3a13ff3b5346734b34b1dae`
- MSI ProductCode：`{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`；UpgradeCode 保持 `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}` 不变（v2.2.0 ProductCode 历史值为 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`，升级时由 MajorUpgrade 自动卸载）。
- 核验内嵌 MSI 与 `release\秘境星仪-2.3.0-x64.msi` 字节级一致：`node scripts/verify-setup.js`（27 项检查，成功输出 `SETUP_VERIFY_OK`，详见「从源码构建」）

> GitHub Releases 页面的发布资产命名为 `MijingXingyi-2.3.0-x64-Setup.exe`、`MijingXingyi-2.3.0-x64.msi` 与 `SHA256SUMS.txt`（小写哈希、两空格分隔、Setup 在前 MSI 在后），内容分别与本地 `release\秘境星仪-2.3.0-x64-安装.exe`、`release\秘境星仪-2.3.0-x64.msi` 一致。v2.3.0 已取代 v2.2.0：v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面（历史交付物与哈希见「版本历史」）。
>
> 每次重新打包时 MSI 的 PackageCode 与安装 EXE 内嵌的 MSI 都会重新生成，两个文件的哈希随之变化；正式下载请以 [Releases 页面](https://github.com/ZTxxxx42/mijing-xingyi/releases) 公布的校验值为准。

#### EXE 安装引导程序

- **为什么需要**：Windows 资源管理器对 `.msi` 文件固定显示系统通用图标（`Msi.Package\DefaultIcon = msiexec.exe,0`，且无 `IconHandler`），MSI 内的 `ARPPRODUCTICON` 只作用于「应用和功能」与快捷方式，无法改变 `.msi` 文件本身的图标。EXE 引导程序把金色应用图标嵌入文件本身（`assets\icon.ico`），并把同一份 MSI 作为托管资源内嵌（资源名 `MijingXingyiSetup.EmbeddedMsi`）。
- **双击行为（v2.3.0 自定义安装向导）**：无参数双击时显示自绘的黑金星点主题 WinForms 向导（760×476、圆角无边框、可拖动，向导徽标 `v2.3.0 · x64`），不再弹出官方 MSI 交互向导。向导共 3 步：
  1. **环境准备**：自检操作系统（64 位 Windows 10/11）、.NET Framework 4.8、WebView2 Runtime 版本；未检测到 WebView2 时提供官方下载链接。
  2. **安装选项**：显示安装目录（`%LOCALAPPDATA%\Programs\秘境星仪`，仅当前用户、免管理员提权）与「自动创建桌面与开始菜单快捷方式」说明；可切换两个选项——「安装完成后立即启动 秘境星仪」（默认勾选）与「快速静默安装（使用当前引导界面进度条）」（默认勾选）。
  3. **部署完成**：显示内嵌 MSI 安装进度（`msiexec` 阶段配合引导进度条；未完成前渐进至 90%，完成后跳至 94% 并进入完成页）；成功页展示拖动旋转 / 滚轮缩放 / 控制台与托盘的上手指引，需要重启时改为提示重启且不自动启动应用，失败时显示错误信息。
- **安装模式**：
  - 勾选「快速静默安装」：调用 `msiexec /i <内嵌MSI> /qn /norestart`，全程只显示引导界面自己的进度条；
  - 不勾选：调用 `msiexec /i <内嵌MSI> /passive /norestart`，显示 MSI 轻量进度条，仍不弹官方交互向导，避免双界面。
  - 内嵌 MSI（内嵌文件名为 `秘境星仪-2.3.0-x64.msi`，释放到临时目录时命名为 `MijingXingyi-2.3.0-x64.msi`）释放到 `%TEMP%\MijingXingyiSetup-*`，结束后自动清理临时目录；不下载、不安装任何额外组件。
  - 安装进行中会拦截关闭（Alt+F4 / 标题栏关闭 / 任务栏关闭），避免强杀进程导致 `msiexec` 与临时目录残留。
  - 向导模式返回真实退出码：成功 `0`；需要重启 `3010` / `1641`（界面提示重启且不自动启动应用）；失败返回 `msiexec` 非零退出码（或 `1`）；用户取消 `0`。
- **命令行参数（无窗口 CLI 模式）**：只要携带任意参数（包括 `/quiet`、`/qn`、`/passive`、`/norestart`、`/s`、`/qb`）即不显示向导，直接透传给 `msiexec`：
  - `/quiet`（或 `/qn`、`/s`）、`/qb`、`/passive`、`/norestart`：透传给 `msiexec`（静默模式返回 `msiexec` 原始退出码；图形/被动模式用户取消 1602 视为正常结束）。
  - `--extract <目录>`：仅释放内嵌 MSI 到指定目录，不启动安装。
  - `--sha256`：输出内嵌 MSI 的 SHA256、字节数与文件名，以两个空格分隔。
  - `--help`：打印用法并退出（exit 0）；不支持参数或 `--extract` 缺少目录时退出码为 2；成功码按 `0` / `3010` / `1641` / `1602` 判定，`finally` 中清理临时目录。
  - 静默安装示例：`release\秘境星仪-2.3.0-x64-安装.exe /quiet /norestart`（本机已验证安装成功退出码为 `0`）。
- **版本信息**：ProductName / CompanyName 为「秘境星仪」，FileVersion / ProductVersion 为 `2.3.0.0`，OriginalFilename 为 `秘境星仪-2.3.0-x64-安装.exe`。
- **清单**：`installer\Setup\setup.manifest` 声明 `asInvoker`（无需管理员），不声明 `dpiAware`，由系统 DPI 虚拟化整体缩放自定义向导，避免高 DPI 下布局错位。

### 安装步骤

1. 双击 `秘境星仪-2.3.0-x64-安装.exe`（推荐）运行黑金星轨自定义安装向导；也可直接双击 `秘境星仪-2.3.0-x64.msi` 使用 WiX 官方简体中文向导，或使用命令行静默安装：`release\秘境星仪-2.3.0-x64-安装.exe /quiet /norestart`。
2. 安装范围固定为**当前用户**（`perUser`），无需管理员权限，默认安装到 `%LOCALAPPDATA%\Programs\秘境星仪`。
3. 安装过程会自动创建桌面快捷方式与开始菜单快捷方式「秘境星仪」。
4. 向导默认在完成后启动「秘境星仪」（可取消勾选）；即使不启动，也可随时从桌面或开始菜单启动。
5. 卸载：Windows「设置 → 应用 → 已安装的应用 → 秘境星仪」→ 卸载；或命令行 `msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn`（本机已验证卸载成功退出码为 `0`、无残留）。
6. 若 `msiexec` 返回 `3010` 或 `1641`（需要重启），请保存工作后手动重启再使用；向导模式会给出重启提示且不会自动启动应用。

安装包（EXE 引导程序与 MSI）与主程序**均未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」即可。

### 从旧版本升级（v1.x / v2.0.0 / v2.1.0 / v2.1.1 / v2.2.0）

- 2.3.0 沿用旧版的 `UpgradeCode`（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），并保持 `MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"`；直接运行新版安装包（`-安装.exe` 或 `.msi` 均可，前者最终调用的仍是同一份 MSI）即可从 Electron 1.x、2.0.0、2.1.0、2.1.1 或 2.2.0 自动升级：安装程序会自动关闭正在运行的「秘境星仪.exe」（先礼貌关闭，必要时强制结束），随后由 MajorUpgrade 自动卸载旧版，再安装 2.3.0。2.0.0 – 2.2.0 均已被 2.3.0 取代（2.2.0 的 ProductCode 历史值为 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`，2.1.1 的 ProductCode 历史值为 `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`，2.1.0 的 ProductCode 历史值为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`，升级时由 MajorUpgrade 自动卸载）。
- **首次接入自动更新**：v2.2.0 及更早版本不含更新器，需手动安装一次 v2.3.0；此后版本可通过应用内更新提示或 `--check-update` 检查新版本。v2.3.0 仅接受发布页中不带预发布后缀的纯三段 semver 标签（带 `-rc` / `-beta` 等后缀的标签视为已是最新，不发布预发布 MSI）。
- **静默升级实测**：先在本机静默安装 2.2.0 Setup（`/quiet /qn /norestart`，退出码 `0`），再静默运行 `release\秘境星仪-2.3.0-x64-安装.exe /quiet /qn /norestart` 返回退出码 `0`：旧 2.2.0 产品注册项 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}` 被 MajorUpgrade 清除，新注册项 `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}` 版本为 2.3.0；安装目录 30 个文件，`秘境星仪.exe` 与 `dist\秘境星仪\秘境星仪.exe` 字节一致（SHA256 `86a6424615c2f1475f9389179290f66c6d40594db7b5ae45ee5cfe0f61b1b9b2`）。随后 `msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn /norestart` 返回退出码 `0`，安装目录与卸载注册项均无残留（用户数据目录 `%LOCALAPPDATA%\MijingXingyi\` 保留）。
- **v2.2.0 安装包**：v2.3.0 取代 v2.2.0 后，v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产（`MijingXingyi-2.2.0-x64-Setup.exe`、`MijingXingyi-2.2.0-x64.msi`、`SHA256SUMS.txt`）仍保留在 GitHub Releases 的 v2.2.0 页面，该页面已注明可从 1.x / 2.0.0 / 2.1.0 / 2.1.1 升级。
- **开机自启保留**：升级触发旧版卸载时不会删除 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的「秘境星仪」值；新版首次启动会把该值刷新为新版 exe 路径。因此之前在旧版中开启的开机自启会继续生效。
- **用户数据保留**：页面用户数据目录 `%LOCALAPPDATA%\MijingXingyi\WebView2`、日志 `host.log`、系统光标设置与更新设置 / 已下载安装包在升级与卸载时都不会被删除；首次使用引导的已读标记保存在该用户数据目录的 `localStorage` 中。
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
| 托盘单击 / 右键 | 弹出菜单：开机自启、黑曜鎏金系统光标（勾选状态实时同步）、「检查更新」「自动检查更新」「自动安装更新」开关、重新加载、退出（退出时播放约 1.66 秒碎屏动画）；发现更新时在「黑曜鎏金系统光标」与「检查更新」之间动态出现更新项（「发现新版本 vX，点击安装更新」「更新 vX 失败，点击重试」等，检查中 / 下载中 / 正在安装时显示状态并禁用） |
| 控制台「低占用」按钮 | 默认开启（按钮高亮、`aria-pressed="true"`）；开启时前台全屏应用自动暂停 3D 渲染与特效，关闭后移除 `html.mj-power-off` 恢复始终渲染 |
| 控制台「鎏金光标」按钮 | 默认开启（按钮高亮、`aria-pressed="true"`）；桌面端点击切换黑曜鎏金系统光标（与托盘菜单同一开关，乐观更新后由宿主回执校准）；独立浏览器预览中仅本地切换并提示「系统光标仅在桌面端生效」 |
| 发现新版本 | 控制台更新区显示「发现新版本 vX」与下载进度，右下角控制台更新横幅与托盘菜单同步提示，首次发现时托盘弹出气泡；发现后自动下载安装包并校验，校验通过后按钮变为「立即更新」（点击后安装并重启；下载期间点击可预约就绪后自动安装），失败时按钮变为「重试」 |
| 前台全屏应用（视频 / 游戏 / 演示等） | 「低占用」开启时宿主检测到覆盖所在显示器的全屏前台窗口后自动暂停页面渲染与特效，退出全屏或切回桌面后自动恢复（重置时钟基准，无时间跳变）；手动「暂停」按钮独立生效 |
| 独立浏览器预览 | 直接打开 `app/index.html` 可体验特效与引导；按 `Ctrl+Shift+E` 预览碎屏退出动画（不会退出宿主） |

补充说明：

- **输入范围**：拖拽与滚轮仅作用于桌面壁纸层——在任务栏、其他应用窗口或控制台面板上滚动不会缩放画面；拖拽旋转进行中不转发滚轮；轻点（位移未超过 3 px 阈值的单击）会被忽略，不触发页面交互。
- **控制台**：面板与右下角圆形小按钮都保留；鼠标进入热区（面板/按钮外扩 48 px，并裁剪到工作区内）时浮现，距屏幕边缘 16 px 定位。
- **新手引导卡片**：`#mj-onboard` 由 `app/fx.js` 懒创建，首次启动 1.1 秒后显示，已读状态写入 `localStorage` 键 `mj_onboard_done_v2`。引导卡片矩形会经 `native/web/preload.js` 并入 `hitRects`（MutationObserver 监听显隐），宿主输入转发在命中区内切换为面板模式，因此在壁纸层中可直接点击卡片按钮。卡片配色随当前主题变量（accentStrong / glowSoft / iconGlow 等）联动金、银青、翠、紫四套主题。
- **视觉特效**：全屏 2D 画布 `#mj-fx-canvas`（`z-index: 35`，`pointer-events: none`）不拦截任何输入。宿主仅在桌面层光标移动 ≥2 px、进出桌面层或 `interactive` 变化时发送 `cursor` 消息（含 `interactive` 字段，表示光标位于桌面层且落在控制台 / `#btn-toggle-ui` / 引导卡片命中区内），左键按下时发送 `clickEffect` 消息；独立浏览器环境（不存在 `window.__XG_ENV__`）直接监听本地指针事件。特效绘制约 30 fps 节流（`RUNTIME_FRAME_MS=31`）、DPR 上限 1.5；光标静止后轨迹约 0.34 秒淡出、微准星静置约 3.6 秒后淡出，全部收敛后 rAF 循环自动停止，空闲零额外开销。宿主模式下光标位于交互命中区（`interactive` 为 true）时跳过 3.6 秒空闲淡出并刷新计时，星盘叠加常驻，离开命中区后恢复空闲淡出与 rAF 休眠。前台全屏应用且「低占用」开启时，特效运行时更新与绘制一并跳过，恢复后由新输入或状态切换唤回循环。
- **主题星盘自定义光标**：`app/fx.css` 在 `:root` 定义 `--mj-cursor` / `--mj-cursor-pointer`（黑曜鎏金默认 32×32 星盘 SVG data-URI，热点 16 16），由 `app/fx.js` 的 `buildCursorSVG(palette, isPointer)` 按当前主题 accent / secondary 生成并通过 `applyThemePalette` 实时写入变量；`#btn-cursor` 在独立模式下同样呈现星盘指针态。仅独立浏览器模式（无 `window.__XG_ENV__`）在指针移动 / 按下时给 `html` 添加 `mj-custom-cursor` 类，隐藏系统指针并替换为星盘光标（可点击控件为星盘指针态、文本输入保留 `cursor: text`）；指针静止约 3.6 秒时给 `html` 添加 `mj-cursor-idle`，先由 CSS 静态主题星盘接管基础区域光标（交互控件仍用指针态），随后画布星环淡出、rAF 休眠，静止时指针不消失；再次移动 / 按下时先将画布星环 alpha 抬至 ≥0.85，待其重新可见后由 `restoreDynamicCursorIfReady` 移除 `mj-cursor-idle`，与 CSS 星盘短暂交叠、无无指针空窗。`#loader`（`z-index: 50`）不在 `cursor: none` 列表内，始终显示 `var(--mj-cursor)`，加载层淡出后由画布星环接管。指针移出、页面隐藏 / 卸载、窗口失焦、碎屏退出（`body.mj-exiting` 时 `#canvas-container` 禁用指针事件、`enableCustomCursor` 直接返回）以及拖拽中 `pointerup` / `pointercancel` 落在视口外或页面失焦时调用 `releaseCustomCursor()` / `disableCustomCursor()` 移除相关类（含 `mj-cursor-idle`）恢复系统指针；`body.mj-exiting` 下兜底 CSS 显式覆盖各 ID、交互控件与滑块 thumb 伪元素以保证特异性。宿主模式绝不添加 `mj-custom-cursor` 或 `mj-cursor-idle`、绝不使用 `cursor: none`；系统指针不隐藏，仅在 `cursor` 消息 `interactive: true` 时于交互命中区叠加 28 px 主题星盘位图（`HOST_CURSOR_DRAW_SIZE=28`，纯视觉），并在交互区内跳过 3.6 秒空闲淡出（保持 `targetAlpha=1` 并刷新计时），点击时刷新活动时间并在未退出且指针在页面内时唤回星盘；离开交互命中区后恢复原空闲淡出与 rAF 休眠。桌面端系统箭头 / 手型指针本身由下述「黑曜鎏金系统光标」替换。
- **黑曜鎏金系统光标**：桌面端默认开启。宿主 `CursorManager` 将内嵌的 `arrow.cur` / `hand.cur` 解压到 `%LOCALAPPDATA%\MijingXingyi\cursors\`（字节长度一致时跳过重写，临时文件原子替换），再用 `LoadCursorFromFileW` + `SetSystemCursor` 替换系统箭头（`OCR_NORMAL`）与手型（`OCR_HAND`）；设置文件 `%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`（`enabled=1/0`，缺失或异常时默认开启，切换时立即写盘）。托盘菜单「黑曜鎏金系统光标」与控制台「鎏金光标」按钮为同一状态的两个入口：托盘点击直接切换并下发 `cursorSetting`，页面点击先乐观更新再上报 `setCursor` 由宿主校准；页面附着 / 重载后宿主会补发当前状态。退出（碎屏退出前、正常结束与清理阶段）、页面线程异常、进程退出、控制台关闭 / 注销与未处理异常等路径都会调用 `SystemParametersInfo(SPI_SETCURSORS)` 还原系统默认指针方案，第二实例不会误还原主实例的光标。若程序被强制结束或异常中断导致指针残留，运行 `秘境星仪.exe --restore-cursors` 即可恢复默认指针（该参数在日志初始化后立即执行并返回，不抢单实例 Mutex、不启动界面）。若系统安全软件（如 360）拦截未签名的 `setSystemCursor` 调用，光标可能不生效，放行后重试即可。环境变量 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 仅供自动化测试隔离使用：跳过真实 apply / restore 与设置写盘，仅记录 `[cursor] test-mode skip-*` 日志；`RestoreHard()` 与 `--restore-cursors` 不受该变量限制。
- **自动更新与更新提示**：后台单线程 `UpdateManager` 检查 GitHub Releases 最新版本（`https://api.github.com/repos/ZTxxxx42/mijing-xingyi/releases/latest`，默认启动延迟 20 秒后首次自动检查，之后每 24 小时一次；`autoCheck` 默认开启）。发现更新后，控制台更新区、更新横幅与托盘菜单 / 气泡同步提示，并自动下载资产 `MijingXingyi-<ver>-x64.msi`、以 `SHA256SUMS.txt` 校验（校验失败删除本次下载并保留错误提示，可点击「重试」重新下载）；下载与校验完成后点击「立即更新」（或下载期间预约）恢复系统光标、播放碎屏动画并优雅退出，由独立守候进程等待 `msiexec /i "<msi>" /qn /norestart` 完成后重新启动应用。`autoInstall` 默认关闭，开启后下载校验就绪会自动安装。安全限制：仅 HTTPS 且域名限于 `api.github.com` / `github.com` / `objects.githubusercontent.com` / `release-assets.githubusercontent.com`，只接受纯三段 semver 标签并严格比较版本防止降级，MSI 上限 64 MiB、重定向上限 4 次、下载总超时 5 分钟（`SHA256SUMS.txt` 上限 64 KB、Releases API 响应上限 2 MB）。无网络或检查失败时静默处理（仅记录日志与托盘 / 更新区的温和提示），不影响壁纸正常使用。
- **更新设置与手动检查**：更新设置保存在 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck=1`、`autoInstall=0`、`lastCheckUtc=...`，UTF-8 无 BOM、LF）；托盘菜单提供「检查更新」「自动检查更新」「自动安装更新」开关，也可在控制台更新区手动检查。命令行运行 `秘境星仪.exe --check-update` 可一次性检查更新并输出单行 JSON（`ok`、`state`、`currentVersion`、`version`、`tag`、`asset`、`notesUrl`、`errorCode`、`error`、`sumsOk`、`sha256`），成功 `available` / `up_to_date` / `disabled` 退出码 `0`，失败退出码 `1`。下载的 MSI 与 `SHA256SUMS.txt` 缓存在 `%LOCALAPPDATA%\MijingXingyi\updates\`，安装日志 `install.log` 记录 `msiexec` 退出码与重启记录（超过 64 KB 自动删除重建）。环境变量 `MIJING_TEST_NO_UPDATE=1` 可关闭后台更新（自动化测试用）；`MIJING_UPDATE_API`、`MIJING_UPDATE_DIR`、`MIJING_UPDATE_STARTUP_DELAY_MS`、`MIJING_UPDATE_INTERVAL_MS`、`MIJING_UPDATE_RETRY_DELAY_MS` 仅供更新冒烟测试隔离使用。
- **低占用与全屏自动暂停**：宿主以 800 ms 间隔调用 `GetForegroundWindow` 检测前台全屏应用：排除本进程窗口、不可见窗口及 `Progman` / `WorkerW` / `Shell_TrayWnd` / `Shell_SecondaryTrayWnd` / `Windows.UI.Core.CoreWindow` 等 shell 类，窗口矩形须覆盖所在显示器范围（容差 2 px）；状态变化时记录 `[fullscreen] active=1|0` 日志并向页面下发 `fullscreenApp`。页面据此给 `html` 添加 / 移除 `mj-fullscreen-app`，在「低占用」开启（无 `mj-power-off`）、非手动暂停且非碎屏退出时跳过 3D 渲染与特效更新，rAF 保留检测以便自动恢复，恢复时重置帧时间基准避免时间跳变；页面隐藏（`document.hidden`）同样跳过渲染。附着重置 / 页面重载后宿主会补发全屏状态；锁屏或会话断开时若处于全屏态会复位为 `false` 并下发。
- **全屏自动暂停的关闭**：控制台点「低占用」按钮关闭（`html` 带 `mj-power-off` 类、按钮去高亮，toast 提示「低占用模式已关闭」），之后即使前台全屏也持续渲染；再次开启恢复自动暂停。「暂停」按钮（`#btn-pause`）与低占用相互独立。
- **开机自启**：默认关闭。开启后写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名「秘境星仪」，值为带引号的 exe 完整路径。
- **单实例**：再次启动 exe 时，第二个进程立即退出，已有实例弹出托盘气泡「已在桌面壁纸层运行。将鼠标移到屏幕右下角可显示控制台。」。
- **锁屏与显示变化**：锁屏时暂停输入轮询、全屏检测与 WebView 渲染（并将全屏状态复位为 `false`），解锁后恢复并自检挂载；分辨率/缩放变化时更新窗口边界、重新挂载并向页面发送新的环境尺寸并补发全屏状态。
- **退出**：托盘菜单 → 退出。宿主先停止输入转发、钩子、全屏定时器并隐藏托盘图标，向页面发送 `exitShatter` 播放约 1.66 秒碎屏动画（碎屏前先还原系统光标），页面回发 `exitShatterDone` 后完成退出；宿主同时设 3000 ms 兜底定时器，页面无响应或 WebView2 未就绪时直接退出。等待退出期间以 `Exiting`（正在退出或已进入碎屏等待）为统一判据，不再重建窗口。进程结束后桌面恢复原壁纸，系统光标恢复默认指针。
- **日志**：`%LOCALAPPDATA%\MijingXingyi\host.log`，记录启动、WebView2 版本、挂载拓扑、重建原因、输入/CDP 异常、碎屏退出握手、系统光标状态与恢复（`[cursor] ...`）、全屏检测变化（`[fullscreen] ...`）、更新检查 / 下载 / 校验 / 安装（`[update] ...`）与退出；超过 512 KB 时截断重写。更新安装日志为 `%LOCALAPPDATA%\MijingXingyi\install.log`（记录 `msiexec` 命令行、退出码与重启信息，超过 64 KB 时删除重建）。
- **用户数据**：`%LOCALAPPDATA%\MijingXingyi\` 下包含 `WebView2\`（页面数据）、`host.log`、`install.log`、`cursor-setting.txt`（系统光标开关）、`cursors\`（解压出的 `.cur` 光标文件）、`update-setting.txt`（更新开关与上次检查时间）与 `updates\`（已下载的 MSI、`SHA256SUMS.txt` 与校验状态）；卸载与升级时保留，可按需手动删除。

## 架构说明

### 从 Electron 到原生宿主

| 维度 | v1.x（Electron 1.3.1） | v2.x（原生宿主；v2.3.0） |
| --- | --- | --- |
| MSI 体积 | 112,058,368 字节（约 106.9 MB） | 1,576,960 字节（约 1.50 MB，约为旧版的 1/71） |
| 渲染引擎 | 随包分发完整 Electron（Chromium + Node.js） | 系统共享的 Microsoft Edge WebView2 Runtime |
| 渲染节奏 | 持续 rAF 渲染，未节流（本次实测 rAF 回调约 94.33 fps，随整机负载波动） | 渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶，v2.3.0 实测实际渲染约 55.26 fps）；特效层 30 fps 节流且空闲自动休眠；前台全屏应用且开启「低占用」时自动暂停渲染 |
| 宿主进程 | Electron 主进程 + 渲染/GPU/工具进程（内置 Chromium） | 单个 WinForms 宿主（`秘境星仪.exe`：v2.3.0 为 516,096 字节，v2.2.0 为 468,992 字节，v2.1.1 为 392,704 字节）+ 系统 WebView2 运行时进程组（页面仍运行在 Chromium 内核中） |
| 运行依赖 | 仅 Windows 10/11 x64 | Windows 10/11 x64 + WebView2 Runtime（Win11/多数 Win10 自带）+ .NET Framework 4.8（自带） |
| 桌面层交互 | koffi 调 Win32 + uiohook 全局滚轮 + `sendInputEvent` | 直接 P/Invoke Win32 + `WH_MOUSE_LL` 全局滚轮 + CDP `Input.dispatchMouseEvent`；v2.1.1 通过 `cursor`（含 `interactive`）/ `clickEffect` / `exitShatter` 消息驱动页面特效、交互区光标叠加与退出动画；v2.2.0 新增 `setCursor` / `cursorSetting`（系统光标开关）与 `fullscreenApp`（前台全屏检测）消息；v2.3.0 新增 `updateStatus`（宿主→页面）与 `checkUpdate` / `downloadUpdate` / `installUpdate` / `setUpdateSetting` / `openUpdateNotes`（页面→宿主）更新消息 |
| 自动更新 | 无 | v2.3.0 起由后台 `UpdateManager` 检查 GitHub Releases 最新版本，下载 `MijingXingyi-<ver>-x64.msi`、按 `SHA256SUMS.txt` 校验后调用 `msiexec /qn /norestart` 静默安装并重启 |
| 视觉特效与引导 | 无 | `app/fx.js` + `app/fx.css`：主题色鼠标光轨 / 微准星、点击特效、碎屏退出动画、首次启动引导卡片与 `?` 重播；v2.2.0 新增黑曜鎏金系统光标、构图与光影重构、金尘 / 呼吸 / 3D 视差、暗角、低占用按钮与全屏自动暂停；v2.3.0 在控制台新增更新区与更新横幅 |

> 宿主自身不含浏览器内核：exe（v2.3.0 为 516,096 字节；v2.2.0 为 468,992 字节；v2.1.1 为 392,704 字节）加上 3 个 WebView2 SDK DLL（共 947,280 字节不变）约 1.4 MB；页面运行在系统共享的 WebView2 运行时中。`dist\秘境星仪\` 构建产物共 30 个文件：v2.3.0 为 2,692,589 字节（约 2.57 MiB），v2.2.0 为 2,627,130 字节（约 2.5 MiB），v2.1.1 为 2,444,230 字节（约 2.33 MB）。

### 性能实测（2.3.0，自动更新与更新提示）

以下为 `node scripts/perf.js` 于 2026-12-29 在本机（Windows 11 build 26300 x64、20 逻辑核心、WebView2 Runtime 159.0.0.0、屏幕 CSS 1536×960 @ DPR 1.25 即物理约 1920×1200、Node v26.12.1）对 `dist\秘境星仪\秘境星仪.exe` 与仓库遗留的旧版 `release\win-unpacked\秘境星仪.exe` 的采样结果，输出 `PERF_OK`，原始报告见 `release\perf-native.txt`（构建产物，不入库）：

| 指标 | v2.3.0 原生宿主（自动更新与更新提示） | 旧版 Electron 1.3.1 | 说明 |
| --- | --- | --- | --- |
| 冷启动 | spawn → target 504 / 416 / 408 ms（3 次）；spawn → 页面就绪 1092 / 949 / 966 ms（3 次，均值约 1.00 s） | 冷启动 1848 ms | 原生版「就绪」指 canvas / WebGL / 控制台均已可用；旧版仅判定 canvas 尺寸 > 0 且 WebGL 版本非空。旧版 target 出现更快，但页面就绪明显更慢 |
| 空闲稳态内存（页面就绪静置 6 s） | 宿主约 48.8 MiB（51,220,480 字节）；进程树总计（7 进程）约 1,108.2 MiB（1,162,039,296 字节） | 4 进程约 1,198.0 MiB（1,256,173,568 字节） | 高负载 WebGL 页面本身占用为主，WebView2 子进程内存与旧版内置 Chromium 相近；宿主自身明显更小 |
| 空闲 CPU（约 10 s 窗口） | 约 32.86% 单核（宿主 0.45% + WebView2 子进程 32.41%） | 118.82% 单核 | 100% = 占满 1 个逻辑核心；与 v2.2.0 实测（33.93%）基本持平，数值随整机负载波动 |
| 页面渲染帧率（约 3 s） | 约 55.26 fps 实际渲染帧 | 94.33 fps（rAF 回调口径） | 原生版渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶）；旧版为未节流 rAF，两者口径不同，不能直接等同对比 |
| 构建产物 | `dist\秘境星仪\` 30 个文件、2,692,589 字节（约 2.57 MiB）；宿主 exe 516,096 字节；3 个 WebView2 SDK DLL 共 947,280 字节 | — | v2.2.0 为 30 个文件、2,627,130 字节，宿主 exe 468,992 字节；v2.3.0 新增 `UpdateManager.cs` 与页面更新区逻辑 |

> 口径说明：
> - 本表中的「空闲」指无用户操作、无鼠标/键盘输入且页面可见；动态壁纸的 Three.js 渲染循环会持续渲染，因此空闲 CPU 反映的是持续渲染开销，并非 0%，数值受整机当前负载影响可能有小幅波动。
> - 内存为工作集（WorkingSet）口径：WorkingSet 含共享内存，多进程架构下进程树求和会高于实际物理内存增量，仅用于同口径对比。
> - 渲染帧率为页面 `window.__mjRendered` 统计的实际渲染帧（渲染循环按 ≥15.5 ms 间隔节流，约 60 fps 封顶）；旧版 Electron 为未节流 rAF，口径不同，不能直接等同对比。
> - v2.3.0 未改动渲染主循环与特效性能路径，与 v2.2.0 实测（空闲单核 33.93%、实际渲染 54.99 fps、宿主 47.3 MiB、进程树 1110.8 MiB、冷启动就绪平均 954.3 ms）基本持平，差异主要来自整机负载波动。
> - 本次采样直接运行现有 `dist` 产物（未执行 MSI 安装/卸载），测试期间注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 与 `MIJING_TEST_NO_UPDATE=1`（禁用自动更新、全程离线）；`release\win-unpacked` 为旧版 Electron 打包产物，仅作对照。内存、CPU 与帧率受显卡、驱动、屏幕刷新率与后台负载影响较大，数值随整机负载波动，以上仅代表该测试机当次结果。
> - 换用 WebView2 的主要收益是安装包与磁盘体积（MSI 约 1.50 MB 对约 106.9 MB）、冷启动就绪更快与持续渲染 CPU 更低，而非页面内存的大幅下降。

#### 2.2.0 实测（2026-12-29，历史对照）

以下为 `node scripts/perf.js` 于 2026-12-29 00:02:44Z–00:03:41Z UTC 在本机（Windows 11 build 26300 x64、20 逻辑核心、WebView2 Runtime 159.0.0.0、屏幕 CSS 1536×960 @ DPR 1.25 即物理约 1920×1200、Node v26.12.1）对 `dist\秘境星仪\秘境星仪.exe` 与仓库遗留的旧版 `release\win-unpacked\秘境星仪.exe` 的采样结果，输出 `PERF_OK`，原始报告见 `release\perf-native.txt`（构建产物，不入库）：

| 指标 | v2.2.0 原生宿主（黑曜鎏金） | 旧版 Electron 1.3.1 | 说明 |
| --- | --- | --- | --- |
| 冷启动 | spawn → target 平均 415.0 ms（387–459 ms，3 次）；spawn → 页面就绪平均 954.3 ms（936–984 ms）；spawn → 下一帧平均 963.3 ms（946–992 ms） | spawn → target 228.0 ms；页面就绪 2440.0 ms | 原生版「就绪」指 canvas / WebGL / 控制台均已可用；旧版仅判定 canvas 尺寸 > 0 且 WebGL 版本非空。旧版 target 出现更快，但页面就绪显著更慢 |
| 空闲稳态内存（页面就绪静置 6 s） | 宿主 WorkingSet 47.3 MiB（Private 27.7 MiB）；子进程合计（6 个）1063.4 MiB（Private 842.0 MiB）；进程树总计（7 进程）1110.8 MiB（Private 869.7 MiB）；10 s 窗口末参考：宿主 48.1 MiB / 子进程 1049.2 MiB / 总计 1097.3 MiB | 宿主 154.9 MiB（Private 114.7 MiB）；子进程合计（3 个）1094.1 MiB（Private 975.9 MiB）；进程树总计（4 进程）1249.0 MiB（Private 1090.6 MiB）；10 s 窗口末参考 1139.1 MiB（Private 979.4 MiB） | 高负载 WebGL 页面本身占用为主，WebView2 子进程内存与旧版内置 Chromium 相近；宿主自身明显更小 |
| 空闲 CPU（约 10 s 窗口） | 合计单核 33.93%（宿主 0.30% + 子进程 33.63%；10.314 s 窗口，合计 CPU 3.500 s） | 合计单核 142.74%（宿主 2.85% + 子进程 139.89%；10.399 s 窗口，合计 CPU 14.844 s） | 100% = 占满 1 个逻辑核心；较 2.1.0 基准（46.73%）进一步下降，数值随整机负载波动 |
| 页面渲染帧率（约 3 s） | 54.99 fps 实际渲染帧（165 帧 / 3000.7 ms；同期 rAF 回调 496 次） | 98.49 fps（rAF 回调口径，296 帧 / 3005.3 ms） | 原生版渲染循环按 ≥15.5 ms 间隔节流（约 60 fps 封顶）；旧版为未节流 rAF，两者口径不同，不能直接等同对比 |
| 构建产物 | `dist\秘境星仪\` 30 个文件、2,627,130 字节（约 2.5 MiB）；宿主 exe 468,992 字节；3 个 WebView2 SDK DLL 共 947,280 字节 | — | v2.1.1 为 30 个文件、2,444,230 字节，宿主 exe 392,704 字节；v2.2.0 新增内嵌 `.cur` 光标资源与页面逻辑 |

> 口径说明：
> - 本表中的「空闲」指无用户操作、无鼠标/键盘输入且页面可见；动态壁纸的 Three.js 渲染循环会持续渲染，因此空闲 CPU 反映的是持续渲染开销，并非 0%，数值受整机当前负载影响可能有小幅波动。
> - 内存为工作集（WorkingSet）/ 私有字节（Private）口径：WorkingSet 含共享内存，多进程架构下进程树求和会高于实际物理内存增量，仅用于同口径对比。
> - 渲染帧率为页面 `window.__mjRendered` 统计的实际渲染帧（渲染循环按 ≥15.5 ms 间隔节流，约 60 fps 封顶）；旧版 Electron 为未节流 rAF，本次 rAF 回调约 98.49 fps。
> - 本次采样未执行 MSI 安装/卸载，直接运行现有 `dist` 产物；`release\win-unpacked` 为旧版 Electron 打包产物，仅作对照。内存、CPU 与帧率受显卡、驱动、屏幕刷新率与后台负载影响较大，数值随整机负载波动，以上仅代表该测试机当次结果。换用 WebView2 的主要收益是安装包与磁盘体积（MSI 约 1.48 MB 对约 106.9 MB）、冷启动就绪更快与持续渲染 CPU 更低，而非页面内存的大幅下降。
> - 清理确认：每次 `terminateHost` 均返回 `cursorRestore=OK(exit=0, 55–60 ms)`，采样末尾兜底执行 `秘境星仪.exe --restore-cursors`（exit=0，40 ms）；`host.log` 尾部 40 行 WARN/ERROR 为 0；无残留进程。测试期间注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1`，未改动本机系统光标设置（`%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt` 不存在）。
> - 前一次采样（2026-12-28 23:57–23:58 UTC，同一产物）：冷启动 spawn→target 平均 439.0 ms（410–460）、就绪平均 1213.7 ms（983 / 1674 / 984）、宿主 47.5 / Private 28.0 MiB、子进程 1100.8 / 880.0 MiB、进程树 1148.3 / 908.0 MiB、10 s 末 48.2 / 1062.3 / 1110.4 MiB、空闲单核 39.29%（宿主 0.30% + 子进程 38.99%；10.379 s / 4.078 s）、55.31 fps（166 帧 / 3001.2 ms，rAF 496）；旧 Electron 对照 spawn→target 224.0 ms、就绪 1869.0 ms、130.88%、81.60 fps。两次差异主要来自整机负载波动。

#### 2.1.0 基准（2026-12-28，历史对照）

> v2.1.1 未改动渲染循环与特效性能路径，性能与 2.1.0 基本持平，沿用 2.1.0 实测基准；v2.2.0 与 v2.3.0 的重新采样分别见上文「2.2.0 实测（历史对照）」与「性能实测（2.3.0）」。以下保留 2026-12-28 的 2.1.0 实测数据。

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
> - 本次采样未执行 MSI 安装/卸载，直接运行现有 `dist` 产物；`release\win-unpacked` 为旧版 Electron 打包产物，仅作对照。内存、CPU 与帧率受显卡、驱动、屏幕刷新率与后台负载影响较大，数值随整机负载波动，以上仅代表该测试机当次结果。

### 原生宿主模块（`native/`）

- `Program.cs`：入口。初始化日志 →（若命令行带 `--restore-cursors`：调用 `CursorManager.RestoreHard()` 还原系统光标后直接返回 0，不抢单实例 Mutex、不启动界面；若命令行带 `--check-update`：调用 `UpdateManager.RunCheckCli(args)` 执行一次性更新检查并输出单行 JSON，成功退出 0、失败退出 1，同样不抢 Mutex、不启动界面）→ 系统 DPI 感知 → 命名 Mutex 单实例（第二实例经命名事件通知已有实例）→ 检查 WebView2 Runtime（缺失时弹窗并可打开官方下载页）→ `CursorManager.Initialize()` → 进入消息循环。注册多条系统光标恢复钩子：`ProcessExit`、`SetConsoleCtrlHandler`、`UnhandledException` 调用 `RestoreHard()`，`Application.ThreadException` 与 `Main` 正常返回 / `finally` 调用 `Restore("thread-exception" / "main-exit")`；`cursorInitialized` 标记保证未拿到 Mutex 的第二实例不会误还原主实例的光标。`APP_VERSION = "2.3.0"`。
- `HostContext.cs`：控制器。托盘图标与菜单（顺序：开机自启、黑曜鎏金系统光标、分隔符、动态更新项（初始隐藏）、「检查更新」「自动检查更新」「自动安装更新」、分隔符、重新加载、分隔符、退出，菜单 `Opening` 时按 `IsLoginItemEnabled()`、`CursorManager.Enabled` 与更新状态回显勾选与文案）、开机自启注册表读写与路径同步（`SyncLoginItemPath`）、单实例激活气泡、显示设置变化（`DisplaySettingsChanged`）与锁屏会话事件（`SessionSwitch`）、窗口重建调度与退出清理。系统光标开关统一经 `SetCursorEnabled(enabled, source)`：调用 `CursorManager.SetEnabled` → 更新菜单勾选 → 向页面下发 `{"type":"cursorSetting","enabled":bool}`；页面重载 / 附着 / 重建 / 解锁等时机重置补发标记并补发 `cursorSetting`、`fullscreenApp` 与 `updateStatus`；页面消息 `setCursor`（`enabled` 非 bool 时忽略）同样进入该入口（`source=page`）。全屏检测由 800 ms 定时器 `fullscreenTimer` 驱动（仅在已附着、未锁屏且未退出时运行）：`DetectForegroundFullscreen()` 用 `GetForegroundWindow` 取前台窗口，排除本进程窗口、不可见窗口与 shell 类（`Progman` / `WorkerW` / `Shell_TrayWnd` / `Shell_SecondaryTrayWnd` / `Windows.UI.Core.CoreWindow`），再以 `GetWindowRect` 与 `Screen.FromHandle(hwnd).Bounds` 比较（容差 `FULLSCREEN_TOLERANCE_PX=2` px）判定全屏；状态变化时记日志 `[fullscreen] active=1|0` 并 `SendFullscreenState()` 下发 `{"type":"fullscreenApp","active":bool}`；附着成功后启动定时器并重置补发标记，锁屏 / 会话断开时若处于全屏态则复位为 `false`、记日志并下发 `false`。v2.3.0 集成 `UpdateManager`：启动时创建并 `Initialize()`（`MIJING_TEST_NO_UPDATE=1` 时禁用），状态变化经 `PushUpdateStatus()` / `NotifyUpdateStateChanged()` 下发 `updateStatus` 并刷新托盘菜单（`SyncUpdateTray()`）与气泡（`UpdateBalloons()`）；页面消息 `checkUpdate` / `downloadUpdate` / `installUpdate` / `setUpdateSetting`（`key=autoCheck|autoInstall`、`value` 布尔）/ `openUpdateNotes`（经 `IsAllowedUrl(uri,false,false)` 校验后打开浏览器）；`BeginInstallUpdate()` 在非退出、非碎屏等待且未重复触发时先 `CursorManager.Restore("update-install")`，选择重启目标 exe（优先 `%LOCALAPPDATA%\Programs\秘境星仪\秘境星仪.exe`，否则当前 exe），通过系统 `cmd.exe` 启动守候进程（等待 `msiexec /i "<msi>" /qn /norestart` 完成并记录 `install.log`，随后重新启动应用），成功后调用 `QuitApp()`，启动失败则回调 `OnInstallLaunchFailed()`。退出流程（`QuitApp`）先停止 `fullscreenTimer`，碎屏分支投递 `exitShatter` 前调用 `CursorManager.Restore("quit-shatter")`，向页面发送 `{"type":"exitShatter"}` 并等待 `exitShatterDone`（3000 ms 兜底定时器 `exitFallbackTimer`）；等待期间以 `Exiting`（`isQuitting || exitShatterPending`）为统一判据，停止输入转发 / 滚轮钩子 / 各定时器并隐藏托盘图标，防止重建窗口竞态；`exitShatterDone` 仅在 `exitShatterPending` 状态被接受，防止页面脚本越权退出；`FinishQuit` 与 `Cleanup` 分别调用 `Restore("finish-quit")` / `Restore("cleanup")` 兜底恢复光标，`Cleanup` 同时 `updateManager.Dispose()`；WebView2 未就绪或消息投递失败时直接 `FinishQuit`。
- `UpdateManager.cs`（v2.3.0 新增）：自动更新核心。后台单线程（`AutoResetEvent wake` + `Queue<Op>`，`OP_CHECK=1` / `OP_DOWNLOAD=2` / `OP_INSTALL=3`）驱动检查、下载与安装；状态枚举 `disabled` / `idle` / `checking` / `up_to_date` / `available` / `downloading` / `verifying` / `ready` / `error` / `installing`，`StatusJson()` 输出 `type:"updateStatus"`、`state`、`currentVersion`、`version`、`tag`、`notesUrl`、`asset`、`progress`、`downloaded`、`total`、`error`、`errorCode`、`autoCheck`、`autoInstall`、`lastCheckUtc`。检查 `GET https://api.github.com/repos/ZTxxxx42/mijing-xingyi/releases/latest`，仅接受纯三段 semver 标签（`SemverRegex=^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$`，带预发布后缀视为已是最新），`CompareSemver` 严格比较防止降级；匹配资产 `MijingXingyi-<ver>-x64.msi` 与 `SHA256SUMS.txt`（`Hex64Regex` 校验 64 位 SHA256）。下载完成后先校验大小（`MAX_MSI_BYTES=64 MiB`）再校验 SHA256，失败置 `error` 并取消；安装由外部守候进程执行 `msiexec`。URL 白名单 `IsAllowedUrl(uri, mockMode, isApiRequest)`：拒绝非绝对 URI、非 http/https、含 `UserInfo` 的地址；常规模式必须 HTTPS 且默认端口，API 仅 `api.github.com`，资产与发布页仅 `github.com` / `objects.githubusercontent.com` / `release-assets.githubusercontent.com`；仅 mock 测试模式允许回环地址（`127.0.0.1` / `::1` / `localhost`）。常量：`MAX_SUMS_BYTES=64 KB`、`MAX_API_BYTES=2 MB`、`MAX_REDIRECTS=4`、`API_TIMEOUT_MS=15000`、`DOWNLOAD_HEADER_TIMEOUT_MS=20000`、`DOWNLOAD_READ_TIMEOUT_MS=20000`、`DOWNLOAD_TOTAL_TIMEOUT_MS=5 分钟`、`DEFAULT_STARTUP_DELAY_MS=20000`、`DEFAULT_INTERVAL_MS=86400000`、`DEFAULT_RETRY_DELAY_MS=2000`、`CLI_BUDGET_MS=18000`。设置 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck=0|1` 默认开、`autoInstall=0|1` 默认关、`lastCheckUtc`，UTF-8 无 BOM、LF，经临时文件原子替换写盘），资产缓存目录 `%LOCALAPPDATA%\MijingXingyi\updates\`。错误码与中文文案：`network` 无法连接更新服务器、`timeout` 检查更新超时、`http` 更新服务器响应异常、`rate_limited` 更新服务繁忙，请稍后再试、`parse` 更新信息解析失败、`asset_missing` 未找到适用于本机的更新安装包、`url_not_allowed` 更新源不受信任，已取消、`sha_missing` 校验文件无效，已取消更新、`size_mismatch` 安装包大小异常，已取消更新、`sha_mismatch` 安装包校验失败，已取消更新、`io` 无法保存更新文件、`launch_failed` 无法启动安装程序、其他（含 `cancelled`）归为「更新失败」（CLI 取消时输出 `errorCode="cancelled"` 且 `error` 为空串）。`RunCheckCli(args)` 供 `--check-update` 使用：`MIJING_TEST_NO_UPDATE=1` 时输出 `{"ok":true,"state":"disabled",...}` 退出 0；mock 模式缺 `MIJING_UPDATE_DIR` 输出 `config` 错误退出 1；检查结果 `available`（含 `version` / `tag` / `asset` / `notesUrl` / `sha256` / `sumsOk=true`）或 `up_to_date` 退出 0；出错退出 1；输出为单行 JSON，非 ASCII 字符转义为 `\uXXXX`。测试隔离环境变量：`MIJING_TEST_NO_UPDATE=1`（禁用更新）、`MIJING_UPDATE_API`（mock API 基址）、`MIJING_UPDATE_DIR`（mock 更新目录）、`MIJING_UPDATE_STARTUP_DELAY_MS`、`MIJING_UPDATE_INTERVAL_MS`、`MIJING_UPDATE_RETRY_DELAY_MS`（测试模式禁止真实安装，记 `[update] install blocked (mock mode)`）。
- `CursorManager.cs`（v2.2.0 新增）：黑曜鎏金系统光标的生命周期管理。读取设置文件 `%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`（`enabled=1/0`，缺失或内容异常默认开启）；从程序集内嵌资源（`mijing.cursor.arrow.cur` / `mijing.cursor.hand.cur`）解压到 `%LOCALAPPDATA%\MijingXingyi\cursors\arrow.cur` / `hand.cur`（先写临时文件再原子替换，目标文件字节长度一致时跳过重写）；以 `LoadCursorFromFileW` + `SetSystemCursor` 替换 `OCR_NORMAL`（箭头）与 `OCR_HAND`（手型），`SetSystemCursor` 成功会接管句柄，失败则 `DestroyCursor` 并记录 `set system cursor failed`。`SetEnabled(want, source)` 为线程安全的统一开关入口（状态未变也会确保系统状态一致），写设置文件并记录 `[cursor] enabled=1|0 source=page|tray`；`Restore(reason)` 调用 `SystemParametersInfoW(SPI_SETCURSORS, 0, IntPtr.Zero, 0)` 还原系统默认指针方案（幂等、不抛异常，记录 `[cursor] restored reason=...`）；`RestoreHard()` 同样还原且绝不抛异常（`Monitor.TryEnter` 250 ms 超时保护），不受测试环境变量限制，供异常钩子与 `--restore-cursors` 使用。测试隔离：设置 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 时 `Apply()` 不调用系统光标 API、不写设置，仅记录 `[cursor] test-mode skip-apply enabled=...`，`Restore(reason)` 仅记录 `[cursor] test-mode skip-restore reason=...`；`RestoreHard()`、`--restore-cursors` 仍真实还原。
- `WallpaperForm.cs`：`FormBorderStyle.None` 的无边框窗体 + WebView2 控件；创建 `%LOCALAPPDATA%\MijingXingyi\WebView2` 用户数据目录，设置浏览器参数、禁用右键菜单/状态栏/缩放/浏览器快捷键、自动拒绝权限请求、导航白名单（仅 `https://app.local/`），并通过虚拟主机映射将 `app.local` 指向 `app\` 目录；启动前将 `window.__XG_ENV__` 与控制台 preload 注入为文档创建脚本。保留 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 环境变量透传，供冒烟测试注入 CDP 调试端口。
- `WallpaperHost.cs`：桌面壁纸层挂载。探测 raised / classic 桌面拓扑，`SetParent` 到 `Progman`（或经典拓扑的 `WorkerW`）并按 z 序插到 `SHELLDLL_DefView` 之下，每 4 秒校验父窗口、样式、矩形与可见性，失效自动重挂载或重建。
- `InputForwarder.cs`：输入转发。60 Hz 轮询光标与左键，`WindowFromPoint` + `GetAncestor` 判定桌面层，维护 idle/pending/drag/panel 状态机，经 CDP `Input.dispatchMouseEvent` 注入拖拽与滚轮事件。v2.1.1 新增：桌面层光标移动 ≥2 px、进出桌面层或 `interactive` 变化时发送 `{"type":"cursor","x","y","inside","interactive"}`（`interactive` 为光标位于桌面层且位于 `panel.HitRects` 内，供页面在交互命中区叠加主题星盘图形），桌面层左键按下时发送 `{"type":"clickEffect","x","y"}`；`panel.HitRects` 现在包含引导卡片矩形，命中时走面板模式。宿主窗口为桌面壁纸常驻层（`WS_CHILD + WS_EX_TOOLWINDOW + WS_EX_NOACTIVATE` 挂到 `Progman`/`WorkerW`，位于桌面图标层之下，不激活不抢焦点、不接收真实鼠标事件）；`InputForwarder` 自身不隐藏也不替换系统指针（系统光标由 `CursorManager` 统一管理，仍不使用 `ShowCursor` / `cursor: none` 隐藏指针）。
- `WheelHook.cs`：独立线程的 `WH_MOUSE_LL` 低级鼠标钩子，采集全局滚轮增量并交给输入转发器过滤。
- `NativeMethods.cs` / `Log.cs` / `app.manifest`：Win32 P/Invoke 声明、日志（`host.log`）、系统级 DPI 感知清单（`app.manifest` 版本 2.3.0.0）。`NativeMethods.cs` 在 v2.2.0 中新增光标相关 P/Invoke：`LoadCursorFromFileW`、`SetSystemCursor`、`DestroyCursor`、`SystemParametersInfoW`，以及 `OCR_NORMAL` / `OCR_HAND`、`SPI_SETCURSORS` 常量。
- `web/preload.js`：注入页面的控制台状态机（固定定位、热区计算、自动淡隐/悬停浮现、折叠交互），通过 `window.chrome.webview` 与宿主交换 `state` / `hover` / `shown` / `env` 消息；v2.1.1 新增用 MutationObserver 监听 `#mj-onboard` 显隐并并入 `hitRects`，以及把宿主的 `cursor` / `clickEffect` / `exitShatter` 消息转发给 `window.__MJ_FX__`（`cursor` 转发为 `onCursor(x, y, !!inside, !!interactive)`，兼容旧 3 参数调用，`interactive` 缺省 `false`），并在碎屏动画完成后向宿主回发 `exitShatterDone`。v2.2.0 新增宿主状态桥 `window.__MJ_HOST__`（`cursorEnabled` 默认 `true`、`fullscreenApp` 默认 `false`，由 `publishHostState()` 复用或创建并持续更新）：收到 `cursorSetting` 更新状态、同步 `#btn-cursor` 的 `.active` / `aria-pressed` 并派发 `mj-cursor-setting`（`{enabled}`）；收到 `fullscreenApp` 更新状态、切换 `document.documentElement` 的 `mj-fullscreen-app` 类并派发 `mj-fullscreen-state`（`{active}`）；在 document 捕获阶段委托绑定 `#btn-cursor` 点击（宿主模式即 `window.chrome.webview` 存在时拦截默认行为，乐观切换本地状态并 `post({type:'setCursor', enabled:next})`，独立模式不拦截、交由页面本地切换）。v2.3.0 扩展状态桥：`window.__MJ_HOST__.update` 保存最近一次更新状态（`hostUpdate`，初始 `null`），收到 `updateStatus` 后更新状态、调用 `publishHostState()` 并派发 `mj-update-status`（事件 `detail` 即状态消息对象），页面更新区据此渲染。

### 页面场景与构图（`app/index.html`）

- **构图配置**：`window.__MJ_CONFIG__` 可在加载前覆盖 `MJ_LAYOUT`（默认 `centerXRatio: 0.55`、`centerYOffsetRatio: 0.02`、`outerScale: 0.93`），取值分别 clamp 到 0.54–0.56、-0.06–0.08、0.92–0.95；通过 `camera.setViewOffset(w, h, -dx, dy, w, h)` 平移构图、`ringsGroup.scale.setScalar(layout.outerScale)` 缩放外圈，`idealCameraDist = Math.max(10.8, outermostRadius * 2.92)`。
- **光影**：`BLOOM_RADIUS = 0.62`、`BLOOM_THRESHOLD = 0.72`、`TONE_EXPOSURE = 1.04`；修正 `UnrealBloomPass` 构造参数顺序为 `(resolution, strength, radius, threshold)`；黑曜金主题环色为香槟金 → 鎏金 → 暗铜渐变，环 / 球体贴图新增细刻度、纵向冷暖与倒角高光 / 蚀刻线，球体采用双层菲涅尔，天空着色器带金雾；全屏暗角 `#mj-vignette`（`position: fixed; inset: 0; z-index: 20; pointer-events: none`，`body.mj-exiting` 时淡出）。
- **氛围动态**：`starField` 1500 颗星点 + `midDustSystem` 150 + `foreDustSystem` 120 金尘层（自定义 `ShaderMaterial`，`aSize` / `aPhase` / `aShade` 属性与 `uTime` / `uPixelRatio` / `uColor` / `uOpacity` / `uDrift` / `uSpeed` / `uSoftness` uniform）；环 / 全息环 / 法阵以 9–16 秒周期错相呼吸（`emissive` / `holo` / `sigil`），暂停时 `animTime` 不累加。
- **3D 视差**：`readPointerTarget()` 优先读取 `window.__MJ_FX__.pointer`，回退到 `mj-pointer` 事件缓存；指针离开视口（`inside=false`）时目标归零，阻尼按 `1-exp(-2.6*delta)` 与帧率无关；环、蓝图、星云、粒子、光晕与法阵随之产生轻微偏移。
- **控制面板新控件**：`#desktop-toggles` 内新增「低占用」`#btn-perf`（默认 active + `aria-pressed="true"`，title「前台全屏应用时自动暂停渲染，降低占用」）与「鎏金光标」`#btn-cursor`（默认 active + `aria-pressed="true"`，title「桌面端显示鎏金系统光标」）；`isLowPowerEnabled()` 以 `html` 是否含 `mj-power-off` 类判定（存在即关闭），`setLowPower(enabled, silent)` 切换该类、按钮状态、调用 `resetRenderBaseline()` 并 toast「低占用模式已开启 / 已关闭」。
- **低占用与全屏暂停**：`state.lowPower` / `state.hostFullscreen` / `state.suspended`；`initPowerState()` 读取 `window.__MJ_HOST__.fullscreenApp` 与 `html.mj-fullscreen-app`，在 `initScene` 末尾调用；`shouldSuspendRendering()` 在 `document.hidden`，或 `!state.isPaused && isLowPowerEnabled() && !isExitShattering() && isHostFullscreenActive()` 时返回 true，此时跳过渲染（`__mjRendered` 不递增）但 rAF 继续检测恢复；恢复时调用 `resetRenderBaseline()`（`clock.start()` 并清零 `__mjFt`）；监听 `mj-fullscreen-state`（`active=false` 时重置）与 `visibilitychange`（可见时重置）。手动暂停 `#btn-pause` 与此独立。
- **光标按钮**：`#btn-cursor` 在宿主模式（存在 `window.chrome.webview`）下直接交 preload 接管，独立模式本地切换并 toast「系统光标仅在桌面端生效」。
- **更新区（v2.3.0 新增）**：`#update-section`（初始 `hidden`、`aria-live="polite"`）位于 `#desktop-toggles` 之后、圆环数量滑块之前，独立浏览器预览保持隐藏；包含紧凑行 `#update-compact`（`#update-compact-text` 当前版本 / 已是最新、手动检查按钮 `#btn-update-check`）与更新横幅 `#update-banner`（`#update-dot`、`#update-title`、`#update-version`、`#update-sub`、`#update-progress-wrap` / `#update-progress-fill`、`#btn-update-primary`、`#btn-update-notes`）。`renderUpdateStatus(snapshot)` 仅在宿主模式渲染 10 种状态：`checking`「正在检查更新…」；`idle` / `up_to_date` 显示「当前版本 vX」（`up_to_date` 追加「· 已是最新」）；`available`「发现新版本 vX」并提示「发现新版本，准备下载…」、按钮「立即更新」；`downloading`「正在下载更新 N%」（进度未知时显示不确定动画并禁用按钮「下载中…」）；`verifying`「正在校验安装包…」；`ready`「更新 vX 已就绪」并提示「已通过完整性校验，点击立即安装，应用将自动重启」（开启自动安装时为「已通过完整性校验，即将自动安装并重启」）、按钮「立即更新」；`error`「更新 vX 失败」/「更新失败」并显示错误文案、按钮「重试」；`installing`「正在安装更新 vX…」并提示「应用即将自动重启」、按钮「正在更新…」禁用；`disabled` 不显示更新区。主按钮按状态发送 `downloadUpdate`（`error` 且已有版本）、`checkUpdate`（`error` 无版本或 `idle` / `up_to_date`）或 `installUpdate`（`available` / `verifying` / `downloading` / `ready`）；`#btn-update-notes` 发送 `openUpdateNotes`。进入 `ready` 时 toast「更新 vX 已就绪」，进入 `installing` 时 toast「正在安装更新，即将重启…」，手动检查确认为最新时 toast「已是最新版本」；`initUpdateUi()` 监听 `mj-update-status` 并读取初始 `window.__MJ_HOST__.update`。

### 页面特效与引导（`app/fx.js`、`app/fx.css`）

- `app/fx.css`：加载层排版（`#loader` 标题 / 副标题样式与间距）、全屏特效画布 `#mj-fx-canvas`（`z-index: 35`、`pointer-events: none`）、引导卡片 `#mj-onboard` 与控制台标题栏 `#btn-guide` 按钮样式、独立浏览器模式自定义星盘光标样式（`html.mj-custom-cursor` 下隐藏系统指针、交互控件使用星盘指针态、文本输入保留 `cursor: text`；`html.mj-cursor-idle` 下基础区域交还 CSS 静态主题星盘 `var(--mj-cursor)`、交互控件仍为 `var(--mj-cursor-pointer)`；`#loader`（`z-index: 50`）不在 `cursor: none` 列表内，始终显示 `var(--mj-cursor)`；`body.mj-exiting #canvas-container` 额外 `pointer-events: none`，兜底恢复 `cursor: auto` 时显式补齐各 ID、交互控件与滑块 thumb 伪元素以保证特异性）、`#btn-cursor` 在独立模式的星盘指针态样式，以及主题 CSS 变量（`--mj-accent` / `--mj-accent-strong` / `--mj-glow` / `--mj-icon-glow` / `--mj-cursor` / `--mj-cursor-pointer` 等）。
- `app/fx.js`：对外暴露 `window.__MJ_FX__`（`onCursor`、`onClick`、`setTheme`、`triggerExitShatter`、`showOnboarding`，v2.2.0 新增 `pointer` 状态），内核包含：
  - 四套主题调色板（黑曜金 `obsidianGold`、天青银 `celestialSilver`、秘法翠 `arcaneEmerald`、虚空紫 `voidAmethyst`），跟随控制台主题切换同步 CSS 变量与特效颜色；v2.2.0 为四套主题追加 `champagne / champagneRgb`、`bronze / bronzeRgb`、`obsidian / obsidianRgb`、`spark / sparkRgb` 字段，供金尘、光晕与星盘细节取色；
  - 运行时鼠标星尘光轨、旋转星盘微准星与点击波纹 / 符文环 / 星火 / 晶屑：`RUNTIME_FRAME_MS=31`（约 30 fps 节流）、DPR 上限 1.5，光标静止后轨迹约 0.34 秒淡出、微准星静置 3600 ms 后淡出，`hasActiveFx()` 收敛后 rAF 循环自动休眠；v2.2.0 在前台全屏（`html.mj-fullscreen-app`）且未关闭低占用（无 `mj-power-off`）、非退出态时跳过更新与绘制并清残留，由 `mj-fullscreen-state`、类名变化（MutationObserver）或新输入 `wakeLoop()` 唤回；
  - 指针状态：`window.__MJ_FX__.pointer` 为归一化 `{x, y, inside}`（原点视口中心，范围 [-1, 1]），宿主 `onCursor` 与独立 `pointermove` 均会更新，离开 / 失焦归零，变化超过 `POINTER_EMIT_EPS = 0.012` 时派发 `mj-pointer` 事件供场景视差读取；
  - 主题星盘光标：`buildCursorSVG(palette, isPointer)` 按主题 accent / secondary 生成 32×32 星盘 SVG（普通态与可点击态，热点 16 16），`applyThemePalette` 实时写入 `--mj-cursor` / `--mj-cursor-pointer`；独立浏览器模式在 `pointermove` / `pointerdown` 时调用 `enableCustomCursor()` 添加 `mj-custom-cursor`（检测到 `body.mj-exiting` 直接返回），静止约 3.6 秒且 rAF 即将休眠前由 `enableIdleCursor()` 给 `html` 添加 `mj-cursor-idle`，以 CSS 静态主题星盘接管基础区域光标，随后画布星环淡出、rAF 休眠；再次输入时 `onCursorInput` 先把画布星环 alpha 抬至 ≥0.85，待 `restoreDynamicCursorIfReady()` 在星环重新可见后移除 `mj-cursor-idle`，与 CSS 星盘短暂交叠、不出现无指针空窗；在 `pointerleave` / `mouseleave` / `documentElement mouseleave` / `visibilitychange(hidden)` / `pagehide` / `beforeunload` / 窗口 `blur` / 碎屏退出 `triggerExitShatter`，以及 `pointerup` / `pointercancel` 时指针位于视口外或页面失焦（`isPointerOutsideOrUnfocused`）时调用 `releaseCustomCursor()`（内部 `disableCustomCursor()` 一并移除 `mj-custom-cursor` 与 `mj-cursor-idle`）并清空按下、悬停与 `interactive` 状态；宿主模式不添加上述类、仅根据 `interactive` 在画布上叠加 `HOST_CURSOR_DRAW_SIZE = 28` px 主题星盘位图（交互命中区期间刷新 `lastMoveAt` 并保持 `targetAlpha=1`，即星盘叠加常驻，离开命中区恢复空闲淡出与 rAF 休眠），`spawnClickEffect` 也刷新 `lastMoveAt` 并在非退出态且 `cursor.inside` 时恢复 `targetAlpha=1`（原地点击可唤回星盘），系统指针本身不隐藏；
  - 碎屏退出动画：`T_CRACK=0.38`、`T_HOLD=0.56`、`T_TOTAL=1.66` 秒，从屏幕中心放射裂纹 → 蓄力定格（至 0.56 s）→ 实时画面碎裂坠落与 3D 翻滚；宿主环境由 `exitShatter` 消息触发，退出期间保持全帧率播放，`finishShatter()` 以 `doneCalled` 防重、try/catch 兜底并仅单次回发 `exitShatterDone`，宿主侧另有 2400 ms 看门狗；独立浏览器预览结束后约 650 ms 移除 `body.mj-exiting`；
  - 首次使用引导卡片：3 步（拖动旋转 / 滚轮缩放 / 控制台与托盘），首次启动 1.1 秒后显示，`localStorage` 键 `mj_onboard_done_v2`，`Esc` 或点击关闭；控制台标题栏 `?` 按钮随时重播；
  - 环境适配：独立浏览器直接监听 `pointermove` / `pointerdown` / `pointerup` / `pointercancel`，启用主题星盘自定义光标（含空闲时 `mj-cursor-idle` CSS 静态星盘交还），并提供 `Ctrl+Shift+E` 预览碎屏动画；存在 `window.__XG_ENV__`（宿主环境）时改由 preload 转发，避免重复触发，绝不添加 `mj-custom-cursor` / `mj-cursor-idle` 或使用 `cursor: none`；`#loader` 淡出前始终显示 CSS 主题星盘，加载层淡出后由画布星环接管。

### 安装包（`installer/`）

- `Product.wxs`：WiX 3.14 定义，Version `2.3.0`、ProductCode `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`、UpgradeCode `{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`（与 Electron 1.x 一致）。`InstallScope="perUser"`、安装目录 `[LocalAppDataFolder]Programs\秘境星仪`、中文 UI（`WixUI_InstallDir`，2052/936 代码页）、完成页「立即启动」、ARP 图标与信息；`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"` 不变，支持从 1.3.1（v1.x）、2.0.0、2.1.0、2.1.1 或 2.2.0 自动升级（2.2.0 ProductCode 历史值为 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`）。
- `shortcuts.xsl`：heat 转换，注入桌面与开始菜单快捷方式，并为子目录补充卸载时的空目录清理。
- `wix/WixUI_zh-CN.wxl`、`wix/WixUI_en-us.wxl`：WiX UI 本地化文件（随仓库提交，缺失时构建脚本会尝试从 WiX 源码仓库下载）。
- 安装前关闭旧进程：`util:CloseApplication` + 早于 `InstallValidate` 执行的内联 JScript 动作 `CloseOldAppEarly`（确保在 MajorUpgrade 卸载旧版之前释放文件）；纯卸载时由 `RemoveRunValueOnUninstall` 清理开机自启值。
- `Setup/Program.cs`、`Setup/setup.manifest`：金色图标 EXE 安装引导程序（WinExe，C# 5，.NET Framework 4.8 自带 `csc.exe` 编译，引用 `System.Windows.Forms` / `System.Drawing`，`/win32icon:assets\icon.ico`），将 `release\秘境星仪-2.3.0-x64.msi` 以资源 `MijingXingyiSetup.EmbeddedMsi` 内嵌（内嵌 MSI 在构建脚本中也按 `MijingXingyi-2.3.0-x64.msi` 校验）。v2.3.0 打包为 `release\秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节，约 1.67 MB），向导徽标显示 `v2.3.0 · x64`，文件版本与产品版本 2.3.0.0，OriginalFilename `秘境星仪-2.3.0-x64-安装.exe`，内嵌与独立 `.msi` 相同的一份 MSI。自 v2.1.0 起包含 760×476 黑金星轨主题 WinForms 自定义安装向导（环境准备 → 安装选项 → 部署完成、进度引导、Alt+F4 拦截、真实退出码、3010/1641 重启提示），同时完整保留无窗口 CLI 模式（`/quiet` `/qn` `/qb` `/passive` `/norestart` `/s`、`--extract`、`--sha256`、`--help`）。`setup.manifest` 声明 `asInvoker` 且不声明 `dpiAware`。由 `scripts/build-setup.ps1` 构建、`scripts/verify-setup.js` 核验（27 项检查）。

## 前端资源优化

v2.0.0 对静态资源做离线化与压缩并为渲染循环加入帧间隔节流；v2.1.1、v2.2.0（黑曜鎏金打磨）与 v2.3.0（自动更新与更新提示）在此基线上更新了页面主体与运行时特效，下表同时保留 v2.1.1 / v2.2.0 对照与 v2.3.0 当前值：

| 资源 | 优化前 | 优化后 | 说明 |
| --- | --- | --- | --- |
| Tailwind CSS | `vendor/tailwindcss.js`（407,279 字节 Play CDN 运行时） | `vendor/tailwind.css`（14,326 字节） | 预编译静态样式，只包含页面实际用到的类；不再在浏览器端实时生成样式，也没有生产环境警告 |
| Three.js | `three.module.js` 1,304,820 字节 | 684,131 字节（约 −48%） | esbuild 压缩为单文件 ES module |
| Three.js addons | 62,381 字节 | 38,706 字节（约 −38%） | esbuild 压缩（OrbitControls、后处理与着色器） |
| 页面主体 | `index.html` 约 120 KB | v2.1.1 为 59,742 字节（约 58 KB）；v2.2.0 为 147,751 字节（约 144 KB）；v2.3.0 为 160,628 字节（约 157 KB） | 内联 CSS/JS 压缩，减少请求数；v2.1.1 更新加载层文案并加入 `?` 重播按钮；v2.2.0 增加场景配置、低占用与光标按钮；v2.3.0 新增控制台更新区、更新横幅与 `renderUpdateStatus` 状态渲染 |
| 运行时特效与引导 | —（v2.0.0 无） | v2.1.1 为 `fx.css` 15,895 + `fx.js` 51,545 字节；v2.2.0 为 `fx.css` 18,914 + `fx.js` 67,129 字节；v2.3.0 为 `fx.css` 24,392 + `fx.js` 67,129 字节 | v2.1.1 起：加载排版、鼠标 / 点击特效、主题星盘自定义光标、碎屏退出动画、首次使用引导卡片；v2.2.0 新增主题扩展色、指针状态、全屏低占用暂停、碎屏看门狗与 28 px 宿主流星盘尺寸；v2.3.0 为更新区与更新横幅补充样式（`fx.js` 未改动）；独立画布，空闲自动休眠 |
| `app/` 合计 | 2,121,822 字节 | v2.1.1 为 1,093,415 字节（约 1.04 MB）；v2.2.0 为 1,200,027 字节（约 1.14 MB）；v2.3.0 为 1,218,382 字节（约 1.16 MB） | 不含构建时复制的 `favicon.ico` |

- **60fps 渲染节流**：`app/index.html` 的渲染循环按 ≥15.5 ms 间隔执行（约 60 fps 封顶，v2.3.0 本机实测实际渲染约 55.26 fps），并暴露 `window.__mjRendered` 计数供 `scripts/perf.js` 统计实际渲染帧；在保持拖拽/滚轮交互流畅的前提下降低持续渲染 CPU（v2.3.0 实测空闲单核 32.86%，旧版 Electron 未节流 118.82%；v2.2.0 历史实测 33.93% 对 142.74%；2.1.0 历史实测 46.73%；2.1.1 沿用 2.1.0 基准；v2.1.1 沿用数据与 v2.2.0 / v2.3.0 复测详见上文「性能实测（2.3.0，自动更新与更新提示）」；数值随整机负载波动）。
- 字体仍为 Inter 拉丁子集（`app/vendor/fonts/` 下 7 个 woff2 + `inter.css`），中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。
- `assets/icon.ico`（141,957 字节）用于 exe、快捷方式与卸载面板图标；`assets/favicon.ico`（10,831 字节，16/24/32/48 四档）仅作为页面 favicon，构建时复制到 `dist\秘境星仪\app\favicon.ico`。
- 原始 Gemini 导出文件保留在 `docs/original-gemini-export.html` 供对照。

## 从源码构建

### 前置条件

- Windows 10/11 x64。
- 系统自带的 .NET Framework 4.8 编译器：`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（源码使用 C# 5 语法）。**编译宿主与页面不需要 Node.js、Visual Studio 或 Electron。**
- PowerShell 7（`pwsh`）用于打包 MSI（`scripts/build-msi.ps1` 声明 `#requires -Version 7.0`）；`scripts/build-native.ps1` 兼容 PowerShell 5.1+ 与 PowerShell 7。
- 首次构建需联网：`build-native.ps1` 会自动下载 WebView2 SDK 1.0.4443.33 到 `.cache\webview2\`；`build-msi.ps1` 会自动下载 WiX 3.14.1（含 `WixUtilExtension.dll`）到 `.cache\wix314\`。
- 黑曜鎏金系统光标资源已随仓库提交（`native/cursors/arrow.cur`、`hand.cur`），`build-native.ps1` 会在编译前检查两者是否存在（缺失直接报错），因此常规构建无需重新生成；如需修改光标或校验一致性，需要 Node.js（`scripts/gen-cursors.js` 零依赖）。
- 冒烟测试、性能采样与安装引导程序核验需要 Node.js（冒烟与性能采样需 22+，使用内置 `fetch` 与全局 `WebSocket`，零外部依赖；`verify-setup.js` 仅用 Node 内置模块）；`package.json` 中不再有任何 npm 依赖；重新生成图标需要 Python 3 + Pillow。

构建前请先从托盘退出正在运行的「秘境星仪」，否则 `dist\秘境星仪\` 下的 exe/DLL 被占用无法覆盖，`build-native.ps1` 会检测并报错。

### 构建命令

推荐构建顺序：（可选）`gen-cursors.js` → `build-native.ps1` → `build-msi.ps1` → `build-setup.ps1` → `verify-setup.js` → `smoke.js` → `smoke-update.js`（`build-msi.ps1` 内部会调用 `build-native.ps1`；`build-setup.ps1` 内嵌上一步产出的 MSI；`smoke-update.js` 为 v2.3.0 新增的自动更新离线 mock 端到端测试）。

```powershell
# 0) 可选：重新生成黑曜鎏金系统光标（.cur / .svg，零依赖；--check 仅校验是否与生成器一致，不写盘）
node scripts/gen-cursors.js
node scripts/gen-cursors.js --check

# 1) 编译原生宿主并暂存产物到 dist\秘境星仪\（exe + 3 个 DLL + app\；会内嵌 native\cursors\*.cur 并检查其存在）
pwsh -NoProfile -File scripts/build-native.ps1

# 2) 打包 MSI（内部会调用 build-native.ps1，再执行 heat / candle / light）
pwsh -NoProfile -File scripts/build-msi.ps1

# 3) 构建 EXE 安装引导程序（内嵌上一步的 MSI，带金色图标与自定义安装向导；可选，发布时推荐）
pwsh -NoProfile -File scripts/build-setup.ps1
pwsh -NoProfile -File scripts/build-setup.ps1 -Msi "release\秘境星仪-2.3.0-x64.msi" -OutFile "release\秘境星仪-2.3.0-x64-安装.exe"   # 可选：覆盖内嵌 MSI / 输出路径

# 4) 核验 EXE 安装引导程序（Node，零外部依赖；不调用 msiexec /i，不改动本机环境）
node scripts/verify-setup.js
node scripts/verify-setup.js --exe "release\秘境星仪-2.3.0-x64-安装.exe" --msi "release\秘境星仪-2.3.0-x64.msi" --app-exe "dist\秘境星仪\秘境星仪.exe"   # 可选：覆盖路径

# 5) 冒烟测试（Node 22+）：启动 dist\秘境星仪\秘境星仪.exe，经 CDP 校验页面加载、画布/WebGL、控制台、特效层、更新区、favicon 与截图
#    运行期间注入 MIJING_TEST_NO_SYSTEM_CURSOR=1（跳过真实系统光标替换）与 MIJING_TEST_NO_UPDATE=1（禁用自动更新、不联网），
#    结束时调用 exe --restore-cursors 兜底恢复系统指针
node scripts/smoke.js
node scripts/smoke.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333   # 可选：覆盖 exe 路径 / CDP 端口

# 6) 自动更新离线 mock 端到端测试（Node 22+；v2.3.0 新增，默认 CDP 端口 9344）
#    只访问 127.0.0.1 上的临时 mock 服务（不联网），输出 UPDATE_SMOKE_OK；不要与 smoke.js / perf.js 并发执行
node scripts/smoke-update.js
node scripts/smoke-update.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9344 --keep-tmp   # 可选：覆盖 exe 路径 / CDP 端口 / 保留临时目录

# 7) 可选：性能采样（Node 22+，约 60 秒；输出 release\perf-native.txt；默认注入 MIJING_TEST_NO_UPDATE=1 与 MIJING_TEST_NO_SYSTEM_CURSOR=1）
node scripts/perf.js
node scripts/perf.js --exe "dist\秘境星仪\秘境星仪.exe" --port 9333 --runs 3   # 可选：覆盖 exe 路径 / CDP 端口 / 采样次数（1–10，默认 3）

# 8) 可选：重新生成应用图标（输出 assets\icon.ico 与 build\icon.png）
python scripts/gen-icon.py
```

`node scripts/gen-cursors.js --check` 成功输出 `CHECK_OK`（不写盘，校验三档尺寸、热区与文件字节是否与生成器一致），`node scripts/gen-cursors.js` 幂等重建 `native/cursors/arrow.cur`、`hand.cur`、`arrow.svg`、`hand.svg`（生成器说明与 PowerShell 5.1 核验注意事项见 `native/cursors/README.md`）。`build-native.ps1` 会在编译前检查 `native/cursors/arrow.cur` 与 `hand.cur` 存在，否则直接抛错；编译时以 `/resource:` 将两者内嵌为 `mijing.cursor.arrow.cur` / `mijing.cursor.hand.cur`，并清空重建 `dist\秘境星仪\`，成功后输出文件清单与 `BUILD_OK`。

`verify-setup.js` 零外部依赖（Node 内置模块 + Windows PowerShell 5.1 只读探测），共 27 项检查，版本号从 `package.json` 读取而非硬编码。核验：内嵌 MSI 与 `release\秘境星仪-2.3.0-x64.msi` 字节级一致（`--sha256` + `--extract` 回读哈希与大小）、命令行参数边界（`--help` exit 0 且输出包含标题/版本/用法、未知参数或 `--extract` 缺目录 exit 2）、PE 内嵌图标为纯金色且与 `秘境星仪.exe` 逐像素一致、资源管理器展示图标（`SHGetFileInfo`）金色占主导（同步文件夹可能叠加蓝色角标，仅记录像素数）、`.msi` 仍为系统通用蓝色图标（记录现状，说明为何提供 EXE 引导程序）、版本信息（ProductName / FileVersion / OriginalFilename / CompanyName）、PE 子系统为 Windows GUI、程序集引用含 `System.Windows.Forms` / `System.Drawing`、清单为 `asInvoker` 且不声明 `dpiAware`、`build-setup.ps1` 已加入 WinForms/Drawing 引用、无残留进程与临时目录 `%TEMP%\MijingXingyiSetup-*`。成功输出 `SETUP_VERIFY_OK`、失败输出 `SETUP_VERIFY_FAILED`（exit 0 / 1）。脚本不会调用 `msiexec /i`，不实际安装。

冒烟测试成功输出 `SMOKE_OK`、失败输出 `SMOKE_FAILED`（exit 0 / 1）；v2.1.1 及之前共 21 项必需检查（2.1.0 引入 `fxApiOk`、`fxCanvasOk`（`#mj-fx-canvas` 的 `pointer-events:none`）、`fxCanvasCountOk`（页面 canvas 数 === 2）；v2.1.1 新增 `fxCursorThemeOk` 与 `fxCursorHostNoHideOk`：前者采用自适应主题探测——读取初始 `--mj-cursor` / `--mj-cursor-pointer` 并解码颜色识别初始主题 key，动态选择与初始不同的目标主题切换并校验两变量色值变化，再恢复初始主题并严格比较恢复后的两个变量与初始值逐字节一致（`restoredMatchesInitial`），不再硬编码具体主题（v2.1.1 实测 `initialThemeKey=obsidianGold → celestialSilver`、`restoredMatchesInitial=true`）；主流程兜底也会恢复到初始主题；后者在宿主模式下调用 `onCursor(x, y, true, true)` 前后及复位后均无 `mj-custom-cursor` 类、`html` / `body` 计算 `cursor` 不为 `none`（v2.1.1 实测 `fxCursorHostNoHideOk=true`）），截图固定保存到 `release\smoke-preview-native.png`。两项光标探测安排在截图之后，额外耗时约 0.5–0.7 秒。脚本运行前若检测到已有「秘境星仪」宿主或本次用户数据目录关联的 `msedgewebview2` 残留会报错退出（exit 1），不会结束其他进程；结束时只清理本次启动的进程树，并校验无残留。v2.2.0 起，`smoke.js` 启动宿主时注入环境变量 `MIJING_TEST_NO_SYSTEM_CURSOR=1`（跳过真实系统光标替换与设置持久化），并在清理阶段调用 `terminateHost` 后执行 `秘境星仪.exe --restore-cursors` 兜底恢复系统指针（结果记入 `cursorRestore`）；v2.2.0 的 `REQUIRED_CHECKS` 扩展为 37 项，在原有 21 项之外新增 16 项：`togglesPresentOk`（控制台「低占用」「鎏金光标」按钮存在）、`togglesInitialStateOk`（两按钮默认 active / aria-pressed）、`vignetteOk`（`#mj-vignette` 暗角覆盖层及样式）、`layoutConfigOk`（`MJ_LAYOUT` 参数与 `__MJ_CONFIG__` 覆写范围）、`fxApiNamesOk`（`__MJ_FX__` 六个 API 与 `pointer` 状态）、`fxPointerOk`（指针归一化与 `mj-pointer` 派发 / 复位）、`hostBridgeOk`（`window.__MJ_HOST__` 与 `mj-cursor-setting` / `mj-fullscreen-state` 事件）、`cursorToggleHostOk`（点击「鎏金光标」经宿主往返切换 `cursorSetting` 并同步按钮）、`perfToggleOk`（「低占用」切换 `html.mj-power-off`）、`fullscreenPauseOk`（模拟全屏类使渲染暂停、移除后恢复且 `__mjRendered` 不倒退）、`exitShatterGuardOk`（`triggerExitShatter` 存在、非退出态无 `body.mj-exiting`、`exitShatterDone` 防重）、`cursorLogOk`（`host.log` 含 `[cursor]` 生命周期日志且无 WARN/ERROR）、`cursorTestModeLogOk`（测试隔离 `test-mode skip-apply` / `skip-restore` 生效）、`cursorRestoreLogOk`（收尾 `restored reason=hard` 且 `--restore-cursors` 正常退出）、`cursorCleanupOk`（`terminateHost` 返回的 `cursorRestore` 成功）、`cursorCliOk`（`--restore-cursors` CLI 退出码 0 且耗时在阈值内）。v2.3.0 中，`smoke.js` 默认额外注入 `MIJING_TEST_NO_UPDATE=1`（彻底禁用自动更新、不联网；可通过外部环境变量 `MIJING_TEST_NO_UPDATE=''` + `MIJING_UPDATE_API` 联调本地 mock），报告共 42 个检查键、41 项必需（多出的诊断字段为 `canvasExpectation`），在原有 37 项之外新增 4 项更新相关必需检查：`updateIsolationOk`（`host.log` 含 `[update] disabled (MIJING_TEST_NO_UPDATE=1)` 且本轮无 github.com / api.github.com / githubusercontent.com 访问，页面更新区不可见）、`updateUiProbeOk`（更新区 UI 合成事件探测：主按钮 / 「查看」按钮状态与文案）、`updatePanelLayoutOk`（更新区布局与控制台面板不重叠、不溢出）与 `updateBrowserHiddenOk`（独立浏览器预览时更新区保持隐藏）；`host.log` 的 `[cursor]` 隔离与 `[update]` 隔离各自成项。

`smoke-update.js` 是 v2.3.0 新增的自动更新离线 mock 端到端测试（默认 CDP 端口 9344），成功输出 `UPDATE_SMOKE_OK`、失败输出 `UPDATE_SMOKE_FAILED`（exit 0 / 1）并打印精简 JSON 报告；它只使用 `127.0.0.1:0` 上的临时 mock HTTP 服务，临时目录为 `os.tmpdir()\mijing-update-smoke-<pid>`（`--keep-tmp` 保留），当前版本从 `native/Program.cs` 的 `APP_VERSION` 读取。子用例分三组：A `--check-update` CLI（A0–A18，覆盖版本/资产/SUMS/URL 白名单/限流/5xx 重试/404/tag 规则，并证明 CLI 确实把请求发到回环 mock）；B in-host mock 端到端（启动 → 下载 → 校验 → ready → DOM → notes/primary 拦截 → 设置持久化 → 周期调度 → `autoInstall` 自动安装拦截 → SHA256 失败拒绝与重试（含合法回环重定向）→ SUMS 缺失 → 恶意重定向 → 资产缺失 → 旧包清理 → 日志守卫）；C 非回环 / 恶意 `MIJING_UPDATE_API` 拒绝（CLI 零外联）。因宿主单实例 Mutex，不要与 `smoke.js` / `perf.js` 并发执行，也不要在同一 Windows 用户会话中共用 WebView2 用户数据目录。

性能采样成功输出 `PERF_OK`、失败输出 `PERF_FAILED`，报告写入 `release\perf-native.txt`（冷启动、空闲内存/CPU、渲染帧率（实际渲染帧，60 fps 封顶下约 55 fps）、产物大小）；采样启动的宿主与旧 Electron 对照进程均注入 `MIJING_TEST_NO_UPDATE=1`（并注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1`），保证全程离线；`scripts/perf.js` 的基线注记随每次实测同步，v2.3.0 为 `dist\秘境星仪\` 30 个文件、2,692,589 字节，宿主 exe 516,096 字节（v2.2.0 为 30 个文件、2,627,130 字节，宿主 exe 468,992 字节；v2.1.1 为 30 个文件、2,444,230 字节，宿主 exe 392,704 字节）；若存在 `release\win-unpacked` 会附带旧版 Electron 对照，每次 `terminateHost` 均附带 `cursorRestore` 结果并在采样末尾统一执行一次 `--restore-cursors` 兜底。

也可以使用 `package.json` 中的脚本别名（需已安装 Node.js 22+ / npm）：`npm run build:native`、`npm run build:msi`、`npm run smoke`、`npm run perf`、`npm run icon`（EXE 安装引导程序与核验脚本暂无 npm 别名，直接使用上述 `pwsh` / `node` 命令）。

`build-msi.ps1` 支持两个参数：

- `-SkipNative`：跳过 `build-native.ps1`，直接打包现有的 `dist\秘境星仪\`。
- `-SourceDir <目录>`：直接指定待打包目录（不调用原生构建）。

`build-setup.ps1` 支持两个参数：

- `-Msi <MSI 路径>`：要内嵌的 MSI，默认 `release\秘境星仪-2.3.0-x64.msi`。
- `-OutFile <EXE 路径>`：输出文件，默认 `release\秘境星仪-2.3.0-x64-安装.exe`。

### 产物位置

- 原生宿主暂存目录：`dist\秘境星仪\`（v2.3.0 实测 30 个文件、2,692,589 字节（约 2.57 MiB），宿主 exe 516,096 字节，3 个 WebView2 SDK DLL 共 947,280 字节；v2.2.0 为 30 个文件、2,627,130 字节，宿主 exe 468,992 字节；v2.1.1 为 30 个文件、2,444,230 字节，宿主 exe 392,704 字节）
  - `秘境星仪.exe`（内嵌 `arrow.cur` / `hand.cur` 光标资源）、`Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`
  - `app\`（`app/` 的完整副本 + `favicon.ico`，含 `fx.css`、`fx.js`）
- 安装包：`release\秘境星仪-2.3.0-x64.msi`（1,576,960 字节，约 1.50 MB，SHA256 `d265c65ad518802424ecd5bb9ca001c06226d0a5446ee0c4bc389cd07a5f3f02`；已发布版本；脚本会打印大小与 SHA256；每次重新打包哈希可能变化）
- EXE 安装引导程序：`release\秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节，约 1.67 MB，SHA256 `72a9c416117dc5287fb45c6f4e5660f56ed3b411c3a13ff3b5346734b34b1dae`；已发布版本；内嵌同一份 MSI，内嵌 MSI 与独立 `.msi` 的 SHA256 一致；脚本会打印 EXE 大小与 SHA256、内嵌 MSI 的 SHA256；每次重新打包哈希可能变化）
- GitHub Release 暂存目录：`release\stage-2.3.0\`（由发布流程生成，含上传资产 `MijingXingyi-2.3.0-x64-Setup.exe`、`MijingXingyi-2.3.0-x64.msi`、`SHA256SUMS.txt` 与发布说明 `notes-v2.3.0.md`）
- 冒烟测试截图：`release\smoke-preview-native.png`
- 性能采样报告：`release\perf-native.txt`（由 `scripts/perf.js` 生成；含旧版对照时需存在 `release\win-unpacked\`）

## 目录结构

```text
app/                          Three.js 壁纸页面（离线化、压缩后的静态资源）
  index.html                  页面主体（内联 CSS/JS；约 157 KB，含构图/光影/金尘/视差/低占用/全屏暂停逻辑与 v2.3.0 控制台更新区/更新横幅）
  fx.css                      启动加载排版、特效画布、引导卡片、主题变量、自定义星盘光标与 v2.3.0 更新区/更新横幅样式
  fx.js                       运行时鼠标/点击特效、主题星盘光标、指针状态、低占用暂停、碎屏退出动画、首次使用引导卡片
  vendor/
    tailwind.css              预编译 Tailwind 静态样式（约 14 KB）
    three/                    three.js 0.169.0 压缩版（module + addons）与 LICENSE
    fonts/                    Inter 字体（woff2 子集 + inter.css）
assets/
  icon.ico                    应用图标（exe、快捷方式、ARP）
  favicon.ico                 页面 favicon（轻量四档尺寸）
native/                       C# 原生宿主源码（.NET Framework 4.8，C# 5）
  Program.cs                  入口：日志、--restore-cursors、--check-update、DPI、单实例、WebView2 运行时检查、光标初始化与恢复钩子
  HostContext.cs              控制器：托盘（含系统光标与更新菜单项/气泡）、自启、显示/会话事件、重建调度、全屏检测、碎屏退出与光标恢复、UpdateManager 集成与安装守候（v2.3.0 更新）
  UpdateManager.cs            自动更新：后台单线程队列、GitHub Releases latest 检查、semver 比较、MSI 下载与 SHA256SUMS 校验、URL 白名单、设置读写、--check-update CLI（v2.3.0 新增）
  CursorManager.cs            黑曜鎏金系统光标：设置读写、.cur 解压、SetSystemCursor 替换、恢复与测试隔离（v2.2.0 新增）
  WallpaperForm.cs            WinForms 窗体 + WebView2 环境与安全设置
  WallpaperHost.cs            桌面壁纸层拓扑探测、挂载、自检
  InputForwarder.cs           桌面层鼠标输入转发（CDP）+ cursor（含 interactive）/clickEffect 特效消息
  WheelHook.cs                全局滚轮钩子（WH_MOUSE_LL）
  NativeMethods.cs            Win32 P/Invoke 声明（含 LoadCursorFromFileW / SetSystemCursor / SystemParametersInfoW 等）
  Log.cs                      宿主日志
  app.manifest                DPI 感知与兼容性清单（2.3.0.0）
  cursors/                    黑曜鎏金光标资源（v2.2.0 新增）
    arrow.cur                 箭头光标（三档 32/48/64，30,894 字节）
    hand.cur                  手型光标（三档 32/48/64，30,894 字节）
    arrow.svg                 箭头矢量设计源
    hand.svg                  手型矢量设计源
    README.md                 光标设计、热区表、生成/校验说明（含 PowerShell 5.1 注意事项）
  web/preload.js              注入页面：控制台状态机、引导卡片 hitRects、特效/退出消息转发、__MJ_HOST__ 状态桥、cursorSetting/fullscreenApp、setCursor、v2.3.0 的 __MJ_HOST__.update 与 mj-update-status 事件
installer/
  Product.wxs                 WiX 3.14 安装包定义（v2.3.0）
  shortcuts.xsl               heat 转换：桌面/开始菜单快捷方式与空目录清理
  wix/                        WiX UI 本地化（WixUI_zh-CN.wxl、WixUI_en-us.wxl）
  Setup/Program.cs            金色图标 EXE 安装引导程序（自定义安装向导 + CLI，内嵌 MSI）
  Setup/setup.manifest        安装引导程序的清单（asInvoker，不声明 dpiAware）
scripts/
  build-native.ps1            用系统 csc.exe 编译宿主并暂存 dist\秘境星仪\（检查并内嵌 cursors/*.cur）
  build-msi.ps1              调用原生构建 + WiX heat/candle/light 生成 MSI
  build-setup.ps1             编译 installer/Setup 为 EXE 安装引导程序并内嵌 MSI
  verify-setup.js             Node 核验 EXE 安装引导程序（27 项：内嵌 MSI 一致性、参数、图标、版本/PE/清单/程序集、残留）
  smoke.js                    Node 冒烟测试（启动 dist exe 经 CDP 校验，v2.3.0 共 42 个检查键、41 项必需检查（含 4 项更新检查）；注入 MIJING_TEST_NO_SYSTEM_CURSOR 与 MIJING_TEST_NO_UPDATE，并用 --restore-cursors 兜底恢复光标）
  smoke-update.js             自动更新离线 mock 端到端测试（v2.3.0 新增；子用例 A 的 --check-update CLI、B in-host mock 端到端、C 非回环/恶意源拒绝；不联网，输出 UPDATE_SMOKE_OK）
  perf.js                     Node 性能采样（冷启动、内存/CPU、渲染帧率（实际渲染帧）、产物大小；注入 MIJING_TEST_NO_UPDATE 保证离线；输出 release/perf-native.txt）
  gen-cursors.js              生成黑曜鎏金系统光标 .cur / .svg（零依赖；--check 仅校验不写盘）（v2.2.0 新增）
  gen-icon.py                 程序化生成黑金浑天仪图标（assets/icon.ico、build/icon.png）
build/icon.png                图标 512x512 母版
release/                      发布与测试产物（已忽略，不入库）：MSI、安装 EXE、stage-2.3.0/（Release 资产与 notes-v2.3.0.md）、smoke 截图、perf-native.txt 等
docs/
  native-refactor-spec.md     v2.0.0 原生重构规格 + v2.1.0 / v2.1.1 / v2.2.0（历史）更新记录 + v2.3.0 自动更新与更新提示更新记录（当前已发布版本）
  screenshots/                效果截图
  original-gemini-export.html 原始 Gemini Canvas 导出文件
package.json                  项目元数据与构建脚本入口（version 2.3.0）
```

构建缓存与产物目录（`.cache/`、`dist/`、`release/`、`installer/obj/` 等）已在 `.gitignore` 中忽略。

## 常见问题

**启动时提示需要 Microsoft Edge WebView2 运行时？**

Windows 11 与绝大多数 Windows 10 已自带 WebView2 Runtime。若系统缺失（常见于精简版系统），程序会弹窗询问是否打开 Microsoft 官方下载页；也可手动访问 <https://developer.microsoft.com/microsoft-edge/webview2/> 安装 Evergreen Bootstrapper，完成后重新启动「秘境星仪」。极少数未更新的 Windows 10 还需确认已安装 .NET Framework 4.8。

**下载页有 `-安装.exe` 和 `.msi`，应该用哪个？**

两者内容等价：EXE 安装引导程序内嵌同一份 MSI。推荐使用 EXE——带金色应用图标，双击进入**自定义安装向导**（环境准备 → 安装选项 → 部署完成）；`.msi` 适合命令行或批量分发（`msiexec /i`）。可用 `node scripts/verify-setup.js` 或 `秘境星仪-2.3.0-x64-安装.exe --sha256` 核对内嵌 MSI 与 `.msi` 的 SHA256 是否一致。

**如何静默安装、批量部署或指定安装选项？**

- `秘境星仪-2.3.0-x64-安装.exe /quiet /norestart`：全程无界面，以 `msiexec /qn /norestart` 安装。
- `... /passive /norestart`：显示 MSI 进度条，无需交互。
- 直接 `msiexec /i 秘境星仪-2.3.0-x64.msi /qn /norestart` 也可（不经过引导程序）。
- 脚本中请检查退出码：`0` 成功；`3010` / `1641` 表示安装或卸载成功但需重启；其余非 0 为失败（如 `1602` 用户取消）。完整参数见上方「EXE 安装引导程序」。

**已经安装了 v1.x、2.0.0、2.1.0、2.1.1 或 2.2.0，如何升级到 v2.3.0？**

直接运行 v2.3.0 的 EXE 引导程序或 `.msi` 即可原地升级，无需先卸载旧版：`UpgradeCode` 不变，`MajorUpgrade` 会自动移除旧产品注册项并更新文件（静默升级实测见上方「从旧版本升级」）。v2.3.0 取代 v2.2.0 后，v2.2.0 安装包不再随仓库 `release\` 提供，但其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面，历史交付物与哈希见「版本历史」。v2.2.0 及更早版本没有内置更新器，升级到 v2.3.0 后才会首次接入自动更新。

**自动更新会不会「偷偷」安装？**

不会。`autoCheck`（自动检查更新）默认开启，但只做只读检查与本机用户数据目录下的下载；`autoInstall`（自动安装更新）默认关闭，下载并校验完成后仍需在控制台更新区、更新横幅或托盘菜单点击「立即更新」才会安装（安装前会保存光标、播放退出并等待 `msiexec` 完成）。开启「自动安装更新」后，才会在下载就绪时自动执行安装，安装过程记录在 `%LOCALAPPDATA%\MijingXingyi\install.log`。

**如何关闭自动检查更新？**

托盘菜单取消「自动检查更新」即可，设置立即写入 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck=0`），之后不再按 24 小时周期联网检查；也可直接编辑该文件后重启程序。关闭自动检查后仍可在托盘菜单点击「检查更新」手动检查。

**如何手动检查是否有新版本？**

三种方式：控制台更新区的「检查更新」按钮、托盘菜单「检查更新」、或命令行 `秘境星仪.exe --check-update`（一次性输出 JSON 后退出，不启动壁纸与单实例互斥）。自动检查时若发现更高版本，会在控制台更新区、更新横幅及托盘菜单/气泡提示。

**更新失败怎么办？**

用户主动触发（检查、下载或安装）失败时，更新区会显示中文错误信息（如「无法连接更新服务器」），主按钮变为「重试」，可点击重试；常见原因包括网络不可用、下载超时、GitHub 限流、`SHA256SUMS.txt` 缺失或校验失败、资产缺失等，`host.log` 中的 `[update]` 日志会记录具体原因。若只是后台自动检查失败，则静默处理、不弹窗也不改变已有状态。失败不会影响壁纸本身继续运行。

**没有网络时能否正常使用？**

可以。壁纸本体完全离线可用；后台自动检查在无网络时静默失败（不弹窗、不打断壁纸运行，状态保持原值并清空错误），用户手动检查时才会显示「无法连接更新服务器」等错误提示。

**下载的更新包校验失败会怎样？**

宿主会按 `SHA256SUMS.txt` 对新下载的 MSI 计算 SHA256，若与清单不一致则判定为 `sha_mismatch`：删除本次下载的 MSI 及 `SHA256SUMS.txt`、将状态置为 `error` 并显示「安装包校验失败，已取消更新」，主按钮变为「重试」，绝不会执行未通过校验的安装包。若 `SHA256SUMS.txt` 中缺少对应 MSI 条目，则按 `sha_entry_missing` 失败处理。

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

动画仅在托盘菜单「退出」时播放；页面需在约 3 秒内回传 `exitShatterDone`，否则宿主兜底直接退出，不会卡住（页面侧另有 2400 ms 看门狗保证单次回发）。页面不可用或刚启动加载时退出，同样是直接退出。浏览器预览时可按 `Ctrl+Shift+E` 单独预览碎屏效果。

**系统光标没有恢复 / 想换回默认箭头和手型？**

正常情况下退出、碎屏退出或进程异常结束都会自动还原系统默认指针方案。若因强制结束进程、断电等原因残留了鎏金光标，可任选一种方式恢复：托盘菜单 / 控制台「鎏金光标」关闭开关，或运行 `秘境星仪.exe --restore-cursors`（立即还原后退出，不启动壁纸、不抢单实例互斥）。设置保存在 `%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`，删除该文件后下次启动会按默认（开启）处理。

**托盘已勾选「黑曜鎏金系统光标」，但桌面指针没有变化？**

部分安全软件（如 360）可能拦截未签名程序调用 `SetSystemCursor`，请在安全软件中放行「秘境星仪.exe」后重新切换开关；也可查看 `host.log` 中的 `[cursor]` 日志（如 `set system cursor failed`、`resource missing`）。独立浏览器预览（直接打开 `app/index.html`）不会替换系统指针，只使用自绘星盘光标。

**全屏看视频或玩游戏时，壁纸还在渲染吗？**

默认不会。控制台「低占用」按钮默认开启，宿主每 800 ms 检测前台全屏应用（排除本进程与桌面 / 任务栏等 shell 窗口），检测到覆盖所在显示器的全屏窗口后页面自动暂停 3D 渲染与特效，退出全屏或切回桌面后自动恢复。若想全屏时仍保持渲染，可在控制台关闭「低占用」。锁屏时渲染与检测也会暂停。注意：全屏检测只针对**前台**窗口，若全屏窗口未获得焦点（极少见）可能仍会继续渲染。

**环境变量 `MIJING_TEST_NO_SYSTEM_CURSOR`、`MIJING_TEST_NO_UPDATE` 等有什么用？**

仅供自动化测试使用。`MIJING_TEST_NO_SYSTEM_CURSOR=1` 时宿主跳过真实系统光标替换、还原与设置写盘，仅记录 `[cursor] test-mode skip-*` 日志，避免冒烟 / 性能测试改动本机光标；`RestoreHard()` 与 `--restore-cursors` 不受该变量影响，因此测试结束时仍可兜底恢复。`MIJING_TEST_NO_UPDATE=1` 时宿主彻底禁用自动更新（不调度、不联网，日志记录 `[update] disabled (MIJING_TEST_NO_UPDATE=1)`），页面更新区保持隐藏。此外还有更新测试隔离变量：`MIJING_UPDATE_API`（覆盖 Releases API 基址，仅回环地址生效）、`MIJING_UPDATE_DIR`（覆盖更新设置与 `updates\` 目录位置）、`MIJING_UPDATE_STARTUP_DELAY_MS` / `MIJING_UPDATE_INTERVAL_MS` / `MIJING_UPDATE_RETRY_DELAY_MS`（缩短首次检查延迟、检查周期与重试间隔，下限 200 ms），供 `scripts/smoke-update.js` 使用。普通使用无需设置。

**安装完成后提示需要重启？**

安装或卸载成功但返回 `3010` / `1641` 时，引导程序会提示重启以完成文件替换；重启前可继续正常使用。这与安装失败（其他非 0 退出码）不同。

**字体/中文显示？**

Inter 字体仅包含拉丁子集，中文按页面原逻辑回退到系统字体（Microsoft YaHei 等）。

**日志与用户数据在哪里？如何清理？**

- 日志：`%LOCALAPPDATA%\MijingXingyi\host.log`（超过 512 KB 自动截断重写；含 `[cursor]` 系统光标、`[fullscreen]` 全屏检测与 `[update]` 自动更新日志）。
- WebView2 用户数据：`%LOCALAPPDATA%\MijingXingyi\WebView2`。
- 系统光标数据：`%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`（开关设置）与 `%LOCALAPPDATA%\MijingXingyi\cursors\`（解压出的 `arrow.cur` / `hand.cur`；缺失时会从宿主内嵌资源重新解压）。
- 更新数据：`%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck`、`autoInstall`、`lastCheckUtc`，UTF-8 无 BOM、LF 换行）、`%LOCALAPPDATA%\MijingXingyi\updates\`（下载的 MSI、`SHA256SUMS.txt` 与临时 `.part` 文件）以及 `%LOCALAPPDATA%\MijingXingyi\install.log`（更新安装守候记录，超过 64 KB 时删除重建）。
- 卸载时安装目录、快捷方式、`HKCU\Software\MijingXingyi` 与自启值会清理，但上述用户数据目录（含更新设置与已下载安装包）会保留；如需彻底清理，退出程序后手动删除 `%LOCALAPPDATA%\MijingXingyi` 即可。

**构建时提示「秘境星仪正在运行」？**

构建脚本会检测同名进程。请先从托盘菜单退出，再重新执行构建。

## 版本历史

### 2.3.0（当前已发布版本，自动更新与更新提示）

> **已发布版本**：`package.json`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup/setup.manifest`、`installer/Setup/Program.cs`（文件版本与产品版本 2.3.0.0，OriginalFilename `秘境星仪-2.3.0-x64-安装.exe`）、`installer/Product.wxs` `Version="2.3.0"` 与构建脚本统一升至 2.3.0 / 2.3.0.0，已重新打包 MSI / Setup 并发布 Release。新 `ProductCode` `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"` 不变，支持从 1.x / 2.0.0 / 2.1.0 / 2.1.1 / 2.2.0 直接升级；卸载 `msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn`。交付物：`release\秘境星仪-2.3.0-x64.msi`（1,576,960 字节，约 1.50 MB，SHA256 `d265c65ad518802424ecd5bb9ca001c06226d0a5446ee0c4bc389cd07a5f3f02`）与 `release\秘境星仪-2.3.0-x64-安装.exe`（1,754,112 字节，约 1.67 MB，SHA256 `72a9c416117dc5287fb45c6f4e5660f56ed3b411c3a13ff3b5346734b34b1dae`，内嵌同一份 MSI，SHA256 与独立 `.msi` 一致）；GitHub Release v2.3.0 资产为 `MijingXingyi-2.3.0-x64-Setup.exe`、`MijingXingyi-2.3.0-x64.msi`、`SHA256SUMS.txt`（小写哈希、两空格分隔、Setup 在前 MSI 在后），暂存目录 `release\stage-2.3.0\`（含 `notes-v2.3.0.md`）。v2.3.0 取代 v2.2.0：v2.2.0 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.2.0 页面。

- **自动更新与更新提示**：新增 `native/UpdateManager.cs`，后台单线程队列（`AutoResetEvent` + `Queue<Op>`，检查 / 下载 / 安装三类操作）与 10 状态状态机（`disabled`、`idle`、`checking`、`up_to_date`、`available`、`downloading`、`verifying`、`ready`、`error`、`installing`）。启动后默认延迟 20 s 首次自动检查，之后每 24 h 一次（`autoCheck` 默认开启）；请求 GitHub Releases `latest`（HTTPS + 域名白名单），仅接受纯三段 semver tag，严格比较版本号防止降级。发现新版本后在控制台更新区、更新横幅及托盘菜单 / 气泡给出提示，并自动下载资产 `MijingXingyi-<ver>-x64.msi`、以 `SHA256SUMS.txt` 校验，校验失败则删除本次下载并保留错误提示（主按钮「重试」重新下载）。`autoInstall` 默认关闭，开启后下载校验就绪时自动安装。下载限制：MSI ≤ 64 MiB、`SHA256SUMS.txt` ≤ 64 KB、API 响应 ≤ 2 MB、重定向上限 4 次、下载总超时 5 分钟。
- **更新安装与设置**：安装时先恢复系统光标（`CursorManager.Restore("update-install")`），优雅退出并通过系统 `cmd.exe` 守候进程等待 `msiexec /i <msi> /qn /norestart` 完成（结果写入 `%LOCALAPPDATA%\MijingXingyi\install.log`）、随后重新启动程序（`HostContext.BeginInstallUpdate()`；因 `CloseOldAppEarly` 会 `taskkill /im 秘境星仪.exe`，不使用同名进程守候）。设置文件 `%LOCALAPPDATA%\MijingXingyi\update-setting.txt`（`autoCheck=1`、`autoInstall=0`、`lastCheckUtc=...`；UTF-8 无 BOM、LF，临时文件原子替换），下载产物存放于 `%LOCALAPPDATA%\MijingXingyi\updates\`。页面协议新增页面消息 `checkUpdate` / `downloadUpdate` / `installUpdate` / `setUpdateSetting` / `openUpdateNotes` 与宿主下发 `updateStatus`；`preload.js` 新增 `window.__MJ_HOST__.update` 与 `mj-update-status` 事件；新增 CLI `秘境星仪.exe --check-update`（一次性输出 JSON 后退出，不启动壁纸与单实例互斥）。控制台新增更新区（`#update-section`、当前版本与「检查更新」、更新横幅 `#update-banner` 与「立即更新 / 查看」）及更新样式。
- **宿主补发标记修复**：`HostContext.cs` 去除 `attach` 成功与 `OnNavigationSucceeded` 中的 `ResetPageStateFlags()`，补发标记（`cursorSettingSent` / `fullscreenSent` / `updateStatusSent`）仅在导航开始、重建、重建窗口、解锁与 reload 时重置，避免新文档 preload 首次 `state` 早于 `attach` / 导航完成时被重复下发 `cursorSetting` / `fullscreenApp`，从而消除全屏暂停与光标状态抖动。
- **测试与构建核验（2026-12-29）**：`node scripts/gen-cursors.js --check` → `CHECK_OK`；`pwsh -File scripts/build-native.ps1` → `BUILD_OK`，`dist\秘境星仪\` 30 个文件、2,692,589 字节（约 2.57 MiB），exe 516,096 字节，3 个 WebView2 SDK DLL 共 947,280 字节不变；`pwsh -File scripts/build-msi.ps1 -SkipNative` → MSI 1,576,960 字节；`pwsh -File scripts/build-setup.ps1` → Setup 1,754,112 字节；`node scripts/verify-setup.js` 27 项 `SETUP_VERIFY_OK`；`node scripts/smoke.js` 42 个检查键、41 项必需检查全部通过，输出 `SMOKE_OK`（新增 `updateIsolationOk`、`updateUiProbeOk`、`updatePanelLayoutOk`、`updateBrowserHiddenOk`，默认注入 `MIJING_TEST_NO_UPDATE=1`）；`node scripts/smoke-update.js` → `UPDATE_SMOKE_OK`（子用例 A `--check-update` CLI A0–A18、B in-host mock 端到端、C 非回环 / 恶意源拒绝 C0–C2，全程仅访问 127.0.0.1 mock、不联网）；`node scripts/perf.js` → `PERF_OK`（详见「性能实测（2.3.0，自动更新与更新提示）」）。静默安装 / 升级 / 卸载实测：先静默安装 2.2.0 Setup（`/quiet /qn /norestart`，退出码 0），再静默运行 `release\秘境星仪-2.3.0-x64-安装.exe /quiet /qn /norestart`（退出码 0），旧 `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}` 注册项被 MajorUpgrade 清除，新注册项 `{998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC}` 版本 2.3.0，安装目录 30 个文件且 `秘境星仪.exe` 与 `dist\秘境星仪\秘境星仪.exe` 字节一致（SHA256 `86a6424615c2f1475f9389179290f66c6d40594db7b5ae45ee5cfe0f61b1b9b2`）；`msiexec /x {998BA04E-48F6-4D1F-9EE0-1B0DC7050CBC} /qn /norestart` 退出码 0，安装目录与卸载注册项均无残留（`%LOCALAPPDATA%\MijingXingyi\` 用户数据保留）。
- **性能实测（2026-12-29）**：冷启动到页面就绪 3 次为 1092 / 949 / 966 ms（均值约 1.00 s；spawn→target 504 / 416 / 408 ms）；稳态空闲 CPU 约 32.86% 单核（宿主 0.45% + WebView2 子进程 32.41%）；渲染约 55.26 fps；内存：宿主约 48.8 MiB（51,220,480 字节），进程树 7 个进程约 1,108.2 MiB（1,162,039,296 字节）。旧 Electron 1.3.1 对照：CPU 118.82% 单核、94.33 fps、4 进程约 1,198.0 MiB（1,256,173,568 字节）、冷启动 1848 ms。与 v2.2.0 基本持平；数值随整机负载波动。
- **已知限制与待办**：
  - 更新包未做代码签名，安装时仍可能出现 SmartScreen「未知发布者」提示；以 GitHub Release 的 `SHA256SUMS.txt` 校验完整性。
  - Release 资产必须严格遵循 `MijingXingyi-<ver>-x64.msi` 与 `SHA256SUMS.txt` 命名，且 `latest` tag 须为纯三段 semver；预发布或不规范 tag 会被视为 `up_to_date` / 校验失败。
  - GitHub API 匿名访问存在速率限制；限流或网络异常时后台自动检查静默失败，需要用户手动重试。
  - 暂无预发布通道：GitHub Releases `latest` 标记为 prerelease 或 tag 带预发布 / 构建后缀时视为 `up_to_date`；静默升级已实测，但由更新器自动安装后重启的完整人工回归、多用户场景仍待补测。
  - 冒烟测试以 `MIJING_TEST_NO_UPDATE=1` 隔离真实联网，端到端更新流程由离线 mock 的 `smoke-update.js` 覆盖。
  - 性能数值随整机负载波动。

### 2.2.0（历史版本，已由 2.3.0 取代）

> **历史版本**：`package.json`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup/setup.manifest`、`installer/Setup/Program.cs`（文件版本与产品版本 2.2.0.0，OriginalFilename `秘境星仪-2.2.0-x64-安装.exe`）、`installer/Product.wxs` `Version="2.2.0"` 与构建脚本统一升至 2.2.0 / 2.2.0.0，已重新打包 MSI / Setup 并发布 Release。新 `ProductCode` `{ADCAC6B4-E731-44C3-A425-EF91435FE3D1}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），`MajorUpgrade AllowSameVersionUpgrades="yes" Schedule="afterInstallValidate"` 不变，支持从 1.x / 2.0.0 / 2.1.0 / 2.1.1 直接升级；卸载 `msiexec /x {ADCAC6B4-E731-44C3-A425-EF91435FE3D1} /qn`。交付物：`release\秘境星仪-2.2.0-x64.msi`（1,556,480 字节，约 1.48 MB，SHA256 `A48EE8AA1CB3979C5C4F24DE7CF6FC65DFBB802BAD5FE23BC3FCE9066C6E16FC`）与 `release\秘境星仪-2.2.0-x64-安装.exe`（1,733,632 字节，约 1.65 MB，SHA256 `0A2C963D636F0B5901E9FCD4C539E9AF43252456D7C9A723F8B11D073B89C1EB`，内嵌同一份 MSI）；GitHub Release v2.2.0 资产为 `MijingXingyi-2.2.0-x64-Setup.exe`、`MijingXingyi-2.2.0-x64.msi`、`SHA256SUMS.txt`。v2.2.0 取代 v2.1.1：v2.1.1 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面。（以上为 v2.2.0 历史交付物，已由 v2.3.0 取代。）

- **黑曜鎏金系统光标**：新增 `native/CursorManager.cs` 与 `native/cursors/`（`arrow.cur`、`hand.cur` 各 30,894 字节，三档 32/48/64；`arrow.svg` / `hand.svg` / `README.md`），由 `scripts/gen-cursors.js`（零依赖、SDF + 8×8 超采样、幂等、支持 `--check`）生成；`build-native.ps1` 编译前检查 `.cur` 存在并以 `/resource:` 内嵌为 `mijing.cursor.arrow.cur` / `mijing.cursor.hand.cur`。`CursorManager` 读取 `%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt`（默认开启），解压 `.cur` 至 `%LOCALAPPDATA%\MijingXingyi\cursors\`，用 `LoadCursorFromFileW` + `SetSystemCursor` 替换 `OCR_NORMAL` / `OCR_HAND`；退出（碎屏前 / 完成 / 清理）、`thread-exception`、`main-exit` 调用 `Restore(reason)`（`SPI_SETCURSORS`，幂等），`ProcessExit` / `SetConsoleCtrlHandler` / `UnhandledException` 与新增 `--restore-cursors` 命令行参数调用 `RestoreHard()`（`Monitor.TryEnter` 250 ms，绝不抛异常，日志初始化后立即执行并返回 0，不抢 Mutex、不启 UI）；`cursorInitialized` 防止第二实例误还原主实例光标。托盘新增「黑曜鎏金系统光标」菜单项（`Opening` 时按实际状态回显），控制台新增「鎏金光标」按钮；协议新增 `setCursor`（页面→宿主）、`cursorSetting`（宿主→页面）、`fullscreenApp`（宿主→页面），页面首次 `state` / 重载重置后补发。测试隔离：`MIJING_TEST_NO_SYSTEM_CURSOR=1` 时 `Apply()` 与 `Restore(reason)` 仅记录 `[cursor] test-mode skip-*` 日志，不调用系统光标 API、不写设置；`RestoreHard()` 与 `--restore-cursors` 不受限。
- **构图与光影重构**：`app/index.html` 新增 `MJ_LAYOUT`（默认 `centerXRatio 0.55`、`centerYOffsetRatio 0.02`、`outerScale 0.93`，可被 `window.__MJ_CONFIG__` 覆盖并 clamp），配合 `camera.setViewOffset` 与外圈缩放；`BLOOM_RADIUS=0.62`、`BLOOM_THRESHOLD=0.72`、`TONE_EXPOSURE=1.04`，修正 `UnrealBloomPass` 构造参数顺序；黑曜金环色改为香槟金 → 鎏金 → 暗铜渐变，环 / 球体贴图细化刻度、倒角与蚀刻线，球体双层菲涅尔，天空金雾，新增全屏暗角 `#mj-vignette`。
- **氛围动态与 3D 视差**：星点 1500 + 中景金尘 150 + 前景金尘 120（自定义 `ShaderMaterial`），环 / 全息环 / 法阵 9–16 秒错相呼吸；`window.__MJ_FX__.pointer`（归一化 `{x, y, inside}`）经 `mj-pointer`（阈值 0.012）驱动球环、蓝图、星云、金尘、光晕与法阵的阻尼视差；`fx.js` 四主题调色板追加 `champagne` / `bronze` / `obsidian` / `spark` 等颜色字段。
- **低占用与前台全屏自动暂停**：控制台新增「低占用」按钮（默认开启，关闭时 `html` 带 `mj-power-off`）；`HostContext` 新增 800 ms 全屏检测定时器（`DetectForegroundFullscreen()`：排除本进程、不可见窗口、`Progman` / `WorkerW` / `Shell_TrayWnd` / `Shell_SecondaryTrayWnd` / `Windows.UI.Core.CoreWindow` 等 shell 类，窗口矩形覆盖所在显示器，容差 2 px），状态变化记录 `[fullscreen]` 日志并下发 `fullscreenApp`；页面 `shouldSuspendRendering()` 在页面隐藏或「低占用 + 前台全屏 + 非手动暂停 + 非碎屏退出」时跳过 3D 渲染与特效更新/绘制，恢复时 `resetRenderBaseline()` 重置时钟基准，rAF 保留检测，锁屏/会话断开时全屏状态复位为 `false`。
- **特效与碎屏润色**：宿主模式交互命中区星盘叠加尺寸由 30 px 调整为 28 px（`HOST_CURSOR_DRAW_SIZE=28`），`#btn-cursor` 纳入独立模式星盘指针态；碎屏阶段常量明确为 `T_CRACK=0.38`、`T_HOLD=0.56`、`T_TOTAL=1.66`，`finishShatter()` 用 `doneCalled` 防重、try/catch 兜底并仅单次回发 `exitShatterDone`，页面侧 2400 ms 看门狗，独立预览结束后约 650 ms 移除 `body.mj-exiting`，退出期间全帧率播放；`preload.js` 新增 `window.__MJ_HOST__` 状态桥、`#btn-cursor` 捕获委托与 `mj-cursor-setting` / `mj-fullscreen-state` 事件。
- **测试与构建核验（2026-12-29）**：`node scripts/gen-cursors.js --check` → `CHECK_OK`；`pwsh -File scripts/build-native.ps1` → `BUILD_OK`，`dist\秘境星仪\` 30 个文件、2,627,130 字节（约 2.5 MiB），exe 468,992 字节，3 个 WebView2 SDK DLL 共 947,280 字节；`pwsh -File scripts/build-msi.ps1 -SkipNative` → MSI 1,556,480 字节；`pwsh -File scripts/build-setup.ps1` → Setup 1,733,632 字节；`node scripts/verify-setup.js` 27 项 `SETUP_VERIFY_OK`；`node scripts/smoke.js` 37 项必需检查全部通过，输出 `SMOKE_OK`（启动时注入 `MIJING_TEST_NO_SYSTEM_CURSOR=1`，清理阶段调用 exe `--restore-cursors` 兜底恢复，`cursorCleanupOk` / `cursorCliOk` 等全部为 true，`host.log` 尾部 40 行 WARN/ERROR 为 0）；`node scripts/perf.js` → `PERF_OK`（2026-12-29 实测：冷启动 spawn→target 平均 415.0 ms、就绪平均 954.3 ms、空闲单核 CPU 33.93%、实际渲染 54.99 fps、宿主 WorkingSet 47.3 MiB、进程树 1110.8 MiB；旧版 Electron 对照 spawn→target 228.0 ms / 就绪 2440.0 ms / 142.74% / 98.49 fps；每次清理 `cursorRestore=OK` 与最终兜底 `--restore-cursors` exit=0，详见「2.2.0 实测（2026-12-29，历史对照）」）。静默安装 / 升级 / 卸载实测：v2.1.1 状态下 `msiexec /i release\秘境星仪-2.2.0-x64.msi /qn /norestart` 退出码 0，文件更新为 2.2.0，旧 2.1.1 产品注册项被 MajorUpgrade 清除；`release\秘境星仪-2.2.0-x64-安装.exe /quiet /norestart` 退出码 0；`msiexec /x {ADCAC6B4-E731-44C3-A425-EF91435FE3D1} /qn /norestart` 退出码 0，无残留（安装目录、Products 注册键、图标目录、Setup 临时目录、`cursor-setting.txt` 均无，无残留进程）。
- **已知限制与待办**：
  - 未签名程序调用 `SetSystemCursor` 可能被 360 等安全软件拦截（放行后重试）；安装包与主程序未做代码签名，SmartScreen 会提示「未知发布者」，属预期行为（点击「更多信息 → 仍要运行」）。
  - `native/cursors/README.md` 记录了 PowerShell 5.1 `System.Drawing.Icon` 无法加载 CUR 的验证注意事项。
  - 冒烟测试未覆盖真实系统光标外观的视觉对比，也未触发真实碎屏退出流程与宿主前台全屏窗口检测（仅验证函数与页面类驱动逻辑）。
  - 静默安装 / 升级 / 卸载已实测通过，但交互式向导逐页点击、多用户与多显示器场景未做完整回归。
  - 全屏检测仅针对前台窗口，全屏窗口未获得焦点（极少见）时可能仍会继续渲染；性能数值随整机负载波动。

### 2.1.1（历史版本，已由 2.3.0 取代）

- **主题星盘自定义光标（独立浏览器预览）**：`app/fx.css` 新增 `--mj-cursor` / `--mj-cursor-pointer`（默认黑曜鎏金 32×32 星盘 SVG data-URI，热点 16 16），`app/fx.js` 的 `buildCursorSVG(palette, isPointer)` 按主题 accent / secondary 实时生成并写入变量。独立浏览器预览（无 `window.__XG_ENV__`）启用 `html.mj-custom-cursor` 自绘星盘光标：基础区域 `cursor: none`，按四套主题以 data-URI SVG 星盘作为指针，交互控件使用 `var(--mj-cursor-pointer)`（星盘指针态），文本输入保留 `text`，`#loader` 始终显示 CSS 主题星盘；指针静止约 3.6 秒时由 `html.mj-cursor-idle` 交还 CSS 静态主题星盘（指针不消失），再次移动 / 按下时先将画布星环 alpha 抬至 ≥0.85 再移除 idle 类，二者短暂交叠、无无指针空窗。恢复系统指针的路径覆盖 `pointerleave` / `mouseleave` / `visibilitychange` / `pagehide` / `beforeunload` / 窗口 `blur`、拖拽出窗松手（`pointerup` / `pointercancel`）及碎屏退出（`isExiting` 守卫 + `body.mj-exiting` 兜底 `cursor: auto` 与 `pointer-events: none`）。
- **宿主模式星盘叠加（不隐藏系统指针）**：原生宿主（桌面壁纸常驻层）绝不隐藏或替换系统指针；仅当 `cursor.interactive`（指针位于桌面层且命中 `panel.HitRects` 交互区）时在 `#mj-fx-canvas` 叠加 30 px 主题星盘图形，并在交互命中区内跳过空闲淡出使星盘常驻，点击可唤回星盘；离开命中区后恢复空闲淡出与休眠。native 侧无任何系统光标隐藏 API（`ShowCursor` / `SetSystemCursor` / `SetCursor` / `WM_SETCURSOR` / `LoadCursor`）。`InputForwarder` 的 `cursor` 消息新增 `interactive` 字段，`preload.js` 以四参数转发 `onCursor(x, y, inside, interactive)`。（以上为 v2.1.1 发布时状态；v2.2.0 已新增 `CursorManager` 替换系统光标并可开关，详见上方「2.2.0」条目。）
- **冒烟检查扩至 21 项**：新增 `fxCursorThemeOk`（动态识别初始主题 → 切换不同主题 → 恢复初始主题并逐字节比对，实测 `initialThemeKey=obsidianGold → celestialSilver`、`restoredMatchesInitial=true`）与 `fxCursorHostNoHideOk`（宿主模式无 `mj-custom-cursor` 类、计算 `cursor` 不为 `none`，实测 `true`）。
- **版本与产物**：`package.json` `version`、`native/Program.cs` `APP_VERSION`、`native/app.manifest`、`installer/Setup/setup.manifest`、`installer/Setup/Program.cs`（AssemblyVersion / FileVersion，Setup exe 实测 FileVersion / ProductVersion 2.1.1.0，OriginalFilename `秘境星仪-2.1.1-x64-安装.exe`）、`installer/Product.wxs` `Version="2.1.1"`、`scripts/build-msi.ps1` 与 `scripts/build-setup.ps1` 的 `$productVersion` 统一升至 2.1.1 / 2.1.1.0。新 `ProductCode` 为 `{02DEF438-CB1E-440C-88C0-B8C96EBDB8EA}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），MajorUpgrade 支持从 1.x / 2.0.0 / 2.1.0 直接升级（2.1.0 ProductCode 历史值为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`）。交付物：`release\秘境星仪-2.1.1-x64.msi`（1,511,424 字节，约 1.44 MB，SHA256 `045F2B0E4A47D2CEE66D9130D3EBB8458FEDA725B57CA30FBC608DDD3EB59AEA`）与 `release\秘境星仪-2.1.1-x64-安装.exe`（1,688,576 字节，约 1.61 MB，SHA256 `D6EB83ED76819730856350B02D1248B395B6152A4A179B51A5F910A1A4F458F9`，内嵌同一份 MSI）；`dist\秘境星仪\` 30 个文件共 2,444,230 字节（约 2.33 MB），宿主 exe 392,704 字节。GitHub Release v2.1.1 资产命名为 `MijingXingyi-2.1.1-x64-Setup.exe`、`MijingXingyi-2.1.1-x64.msi`、`SHA256SUMS.txt`。（以上为 v2.1.1 历史交付物，已由 v2.2.0 取代；v2.1.1 安装包不再随仓库 `release\` 提供，其 Release 资产仍保留在 GitHub Releases 的 v2.1.1 页面。）
- **验证结论**：原生构建 `BUILD_OK`；`node scripts\verify-setup.js` 27 项 `SETUP_VERIFY_OK`；`node scripts\smoke.js` 21 项必需检查 `SMOKE_OK`；`node scripts\perf.js` `PERF_OK`（渲染循环未改动，性能与 2.1.0 基本持平，历史实测数据保留为 2.1.0 基准）。
- 本版本包含 2.1.0 引入的全部特性（见下条历史记录）：首次使用引导卡片、运行时视觉特效、碎屏退出动画、启动加载优化、自定义安装向导。

### 2.1.0（历史版本，已由 2.3.0 取代）

- **首次启动引导卡片**：新增三步引导（`#mj-onboard`，启动后约 1.1 s 出现），说明旋转/缩放、控制台与托盘；支持点击遮罩、`Esc` 或「知道了」关闭，适配四套主题色；已读状态记于 `localStorage` 键 `mj_onboard_done_v2`，控制台 `?` 按钮（`#btn-guide`）可随时重播。
- **运行时视觉特效**：新增 `app/fx.js` 与 `app/fx.css`，覆盖式画布 `#mj-fx-canvas`（`z-index: 35`、`pointer-events: none`）绘制鼠标拖尾、微准星、点击涟漪/粒子、控制台按钮高亮与 `?` 按钮提示；30 fps 节流（`RUNTIME_FRAME_MS=31`）、DPR 上限 1.5，空闲约 3.6 s 后渐隐并停止 rAF 休眠，不增加常态 CPU 负担。
- **碎屏退出动画**：托盘「退出」改为两阶段握手——宿主下发 `exitShatter`，页面播放约 1.66 s 的玻璃碎裂动画后回传 `exitShatterDone`，宿主收到即退出；页面不可用或 3 s 超时由宿主兜底直接退出。浏览器预览中按 `Ctrl+Shift+E` 可单独预览该动画。
- **启动加载优化**：页面出现前显示「秘境星仪 / 正在唤醒神圣几何法阵...」加载排版，并提前建立 WebView2 预热；本机冷启动就绪平均 1.64 s（n=3，旧版 Electron 2.87 s；数值随整机负载波动），宿主 spawn→目标平均 865 ms（旧版 Electron 788 ms）。
- **自定义安装向导**：EXE 安装引导程序改为 760×476 自绘向导（环境准备 → 安装选项 → 部署完成），提供「安装完成后立即启动 秘境星仪」与「快速静默安装（使用当前引导界面进度条）」两个选项，实时展示安装进度与真实退出码提示（0 / 3010 / 1641 / 1602）；安装过程中拦截 Alt+F4；原有 CLI 参数（`/quiet`、`/passive`、`/norestart`、`--extract`、`--sha256`、`--help`）保持不变；清单改为 `asInvoker` 且不声明 `dpiAware`，保证画面清晰。
- **性能继续下降**：空闲 CPU 单核约 46.7%（旧版 Electron 172.4%），宿主自身 WorkingSet 47.3 MiB，渲染 54.9 fps（165 帧 / 3005.8 ms，rAF 侧 497 次），交互时不再全速空转。详见「2.1.0 基准（2026-12-28，历史对照）」。数值随整机负载波动。
- **版本与产物**：`package.json`、宿主、安装引导程序与 MSI 统一升至 2.1.0，新 `ProductCode` 为 `{C7D7BAF1-29F3-469A-975C-A8D99646A5F8}`，`UpgradeCode` 不变（`{3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`），支持从 v1.x / v2.0.0 直接升级。交付物：`release\秘境星仪-2.1.0-x64.msi`（1,503,232 字节，约 1.43 MB）与 `release\秘境星仪-2.1.0-x64-安装.exe`（1,680,384 字节，约 1.60 MB）；`dist\秘境星仪\` 30 个文件共 2,424,507 字节（2.31 MB），宿主 exe 392,704 字节。

### 2.0.0（历史版本，已由 2.3.0 取代）

- **架构重构**：由 Electron 改为 C#（.NET Framework 4.8）WinForms 原生宿主 + 系统 WebView2 运行时；不再依赖 Node.js / Electron，移除旧 `electron/` 目录与 `scripts/afterPack.js`。
- **体积大幅下降（v2.0.0 历史值，已由 2.1.1 取代）**：MSI 由 112,058,368 字节（约 106.9 MB）降至 1,490,944 字节（约 1.42 MB）；宿主 exe 387,072 字节，`dist\秘境星仪\` 全部 28 个文件合计 2,370,695 字节（2.26 MB）。
- **性能实测（本机，v2.0.0 历史基线）**：相比旧版 Electron，冷启动就绪约 0.95 s（旧版约 2.07 s），空闲 CPU 单核 60.57%（旧版 137.92%；多次采样原生约 35%–61%、旧版约 126%–138%），页面渲染帧率约 54 fps（60 fps 封顶下的实际渲染帧；旧版未节流 rAF 约 90 fps）；宿主自身 WorkingSet 47.4 MiB（旧版 149.1 MiB），页面子进程内存与旧版接近（进程树总计约 1098.5 MiB 对 1204.9 MiB，Private 863.5 MiB 对 1052.4 MiB）。2.1.1 性能沿用 2.1.0 实测基准；v2.2.0 与 v2.3.0 均已重新采样，见上文「性能实测（2.3.0，自动更新与更新提示）」中的「2.2.0 实测」与「2.1.0 基准」小节。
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

- `docs/native-refactor-spec.md`：v2.0.0 原生重构规格与协作契约（状态：已完成，正文保留为历史），并附 v2.1.0 / v2.1.1 / v2.2.0 更新记录（历史）与 v2.3.0 更新记录（自动更新与更新提示，当前已发布版本；含版本号统一表、ProductCode、升级/卸载、`UpdateManager` 状态机与协议、`--check-update` CLI、更新安全策略、补发标记修复、smoke 41 项 / smoke-update 与 perf 实测、交付物与已知限制），记录宿主行为、输入转发、托盘自启、构建与打包约定。
- `native/cursors/README.md`：黑曜鎏金系统光标的设计、文件清单、三档尺寸与热区表、生成与校验命令、PowerShell 5.1 核验注意事项。
- `docs/original-gemini-export.html`：重构前的原始 Gemini Canvas 导出文件。
- `docs/screenshots/`：效果截图。
- `release\perf-native.txt`：执行 `node scripts/perf.js` 生成的性能采样报告（构建产物，不入库）。
