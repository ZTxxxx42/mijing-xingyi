# 秘境星仪 · 3D 动态桌面壁纸

将 Three.js 打造的「星轨 · 秘境星仪」3D 互动场景完全离线化，封装为轻量级 **Windows x64 原生桌面应用**（C# .NET Framework 4.8 + 系统 WebView2 运行时），同时支持导出为 **Wallpaper Engine** 壁纸包。

启动后以**桌面壁纸模式**常驻运行：铺满主屏、位于桌面图标之下、不占任务栏、不进 Alt-Tab，桌面图标点击、双击、右键菜单均不受影响。

- **GitHub 仓库**：<https://github.com/ZTxxxx42/mijing-xingyi>
- **版本发布页**：<https://github.com/ZTxxxx42/mijing-xingyi/releases>
- **当前版本**：`v2.5.0`（支持自动更新、4 套主题 M4A 配乐、Phase 3 视觉升级与 Wallpaper Engine 导出）

---

## 效果预览

![控制台浮现（v2.5.0）](docs/screenshots/console-preview.png)

更多 `v2.5.0` 存档截图：[默认视角](docs/screenshots/drag-before.png) · [拖拽旋转后](docs/screenshots/drag-after.png) · [滚轮放大](docs/screenshots/wheel-in.png) · [滚轮缩小](docs/screenshots/wheel-out.png)。

---

## 核心特性

### 3D 场景与氛围表现
- **四套主题与平滑过渡**：黑曜鎏金、苍穹秘银、秘境翡翠、虚空紫晶，切换时通过 `applyInterpolatedThemeColors` 平滑插值过渡色彩。
- **一键氛围预设**：内置「静谧深空 / 圣物觉醒 / 极简低扰」3 套预设，控制台布局紧凑并持久化偏好设置。
- **层次化视觉细节**：双层菲涅尔中心球体与脉冲壳层、多环刻度与蚀刻贴图、发丝星轨与游走星辰节点、天空盒 LUT 噪声雾、远近景金尘与前景散景粒子，配合全屏暗角与鼠标准心/光轨视差。
- **运行时特效与引导**：独立画布 `#mj-fx-canvas`（`pointer-events: none`）承载主题色鼠标光轨、旋转星盘微准星与点击波纹/星火；约 30 fps 节流、空闲自动休眠。首次启动提供 3 步引导卡片，控制台 `?` 可随时重播。
- **黑曜鎏金系统光标（桌面端）**：默认将系统箭头与手型替换为内嵌鎏金 `.cur` 光标，控制台或托盘可随时开关，退出或异常中断时自动恢复（亦支持 `--restore-cursors` 手动还原）。
- **碎屏退出动画**：通过托盘退出时播放约 1.66 秒玻璃碎裂转场；独立浏览器预览中按 `Ctrl+Shift+E` 可体验该动画。

### 主题配乐与音画律动
- 内置 4 首主题专属 M4A 成品配乐（`app/audio/`，中文源文件位于 `主题配乐/`）：
  | 主题 | 音频文件 | 大小 |
  | --- | --- | --- |
  | 黑曜鎏金 | `app/audio/obsidian-gold.m4a` | ~1.92 MiB |
  | 苍穹秘银 | `app/audio/celestial-silver.m4a` | ~1.92 MiB |
  | 秘境翡翠 | `app/audio/arcane-emerald.m4a` | ~1.92 MiB |
  | 虚空紫晶 | `app/audio/void-amethyst.m4a` | ~1.94 MiB |
- **干净直出音频链路（`app/bgm.js`）**：保留高保真原声，仅保留 28 Hz 次声波高通与防削波限幅保护（默认响度 `1.2`），切歌时短淡出/淡入防爆音；音频加载异常时自动回退至轻柔合成环境音。
- **互动细节**：内置 `AnalyserNode` 驱动 3D 音频律动；保留机械钟表擒纵滴答声独立开关；系统休眠/锁屏时自动淡出并在恢复后继续播放。

### 性能与低功耗设计
- **渲染与资源优化**：关闭冗余 WebGL 缓冲与抗锯齿并封顶 DPR 1.5；天空盒噪声改用 `256×256` LUT 纹理；跨主题复用静态 PBR 贴图；渲染循环约 60 fps 封顶节流，休眠时彻底停止 `requestAnimationFrame` 空转。
- **原生宿主省电**：支持前台全屏自动暂停、最大化/电池省电托盘开关、锁屏自动暂停渲染与输入；输入轮询自适应退避（16 ms → 100 ms）；日志文件常驻句柄并 512 KB 自动滚动。
- **完全离线运行**：Three.js、Tailwind CSS、Inter 字体与音频资源均已本地化，壁纸本体无需联网即可运行（仅自动更新检查会访问 GitHub Releases）。

### 自动更新与系统托盘
- **后台静默检查更新**：启动后后台检查 GitHub Releases 最新版本（默认每 24 小时一次，可开关），发现新版本后在控制台更新区、更新横幅与托盘菜单同步提示。
- **校验与无感安装**：自动下载 `MijingXingyi-<ver>-x64.msi` 并以 `SHA256SUMS.txt` 校验，仅接受 HTTPS 官方域名与严格升序三段 semver 版本号。点击「立即更新」后，由独立 `--install-update` 守候进程（无 `cmd.exe` 拼接）调用 `msiexec /qn /norestart` 静默升级并自动重启应用。
- **系统托盘菜单**：提供开机自启、黑曜鎏金系统光标、最大化/电池省电、更新检查与自动开关、重新加载及退出；单实例运行，重复启动会弹出托盘气泡提示。

---

## 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11 x64 |
| WebView2 Runtime | 系统共享 Microsoft Edge WebView2 Runtime（Win11 及多数 Win10 自带；缺失时启动会提示并跳转[官方下载页](https://developer.microsoft.com/microsoft-edge/webview2/)） |
| .NET Framework | 4.8（Windows 10 1903+ 与 Windows 11 自带） |
| 显示器 | 桌面壁纸模式默认铺设主显示器 |

---

## 下载与安装

最新安装包位于 [GitHub Releases](https://github.com/ZTxxxx42/mijing-xingyi/releases) 或本地构建目录 `release\`（含 4 套主题 M4A 音频后的 `v2.5.0` 构建体积约 9 MB，仍远小于早期 Electron v1.3.1 的约 106.9 MB）：

| 文件 | 体积（当前构建） | 说明 |
| --- | --- | --- |
| `release\秘境星仪-2.5.0-x64-安装.exe`（推荐） | 9,659,392 字节（约 9.21 MiB） | 带金色应用图标，双击进入黑金星轨自定义安装向导（环境准备 → 安装选项 → 部署完成） |
| `release\秘境星仪-2.5.0-x64.msi` | 9,482,240 字节（约 9.04 MiB） | 标准 WiX 中文 MSI 安装包，适合静默部署或企业分发 |

- **安装方式**：当前用户安装（`perUser`），无需管理员权限，默认目录 `%LOCALAPPDATA%\Programs\秘境星仪`（可在安装向导第 2 步点击「更改…」自由选择其他盘符/目录，亦支持命令行 `INSTALLDIR=D:\路径`），自动创建桌面与开始菜单快捷方式；后续自动更新会沿用已选目录。
- **静默安装 / 卸载**：
  ```powershell
  # 静默安装
  .\release\秘境星仪-2.5.0-x64-安装.exe /quiet /norestart

  # 卸载（当前 ProductCode）
  msiexec /x {3A7211AA-D9DA-4960-92E4-5D1471E57A9C} /qn
  ```
- **从旧版升级**：沿用 `UpgradeCode {3F6B1C9A-72D4-4E8B-9A15-6C2D5E8F4B70}`，可直接覆盖升级 `v1.x` / `v2.0.0` / `v2.1.x` / `v2.2.0` / `v2.3.0` / `v2.4.0`，自动保留开机自启与用户数据。
- **未签名提示**：安装包未做代码签名，首次运行时如遇 SmartScreen 提示，点击「更多信息 → 仍要运行」即可。

---

## 使用说明

| 操作 | 说明 |
| --- | --- |
| 桌面空白处左键拖动 | 旋转球体与星环，切换观察角度 |
| 桌面空白处滚动滚轮 | 向上放大、向下缩小 |
| 鼠标移至屏幕右下角 | 唤出「秘境星仪控制台」（移开约 1.8 秒自动淡出） |
| 控制台「星仪配乐」/「滴答」 | 开关主题 M4A 配乐与机械钟表擒纵滴答声 |
| 控制台「氛围预设」 | 一键切换静谧深空 / 圣物觉醒 / 极简低扰 |
| 控制台「低占用」/「鎏金光标」 | 开关前台全屏自动暂停渲染与黑曜鎏金系统光标 |
| 控制台 `?` 按钮 | 重播首次启动新手引导卡片 |
| 托盘图标单击 / 右键 | 开机自启、光标、省电策略、更新检查、重新加载、碎屏退出 |
| 命令行 `--restore-cursors` | 异常中断导致指针残留时，一键恢复系统默认光标 |
| 命令行 `--check-update` | 一次性检查更新并输出单行 JSON 结果 |

> 也可直接用浏览器打开 `app/index.html` 预览画面与音频（`Ctrl+Shift+E` 可预览碎屏动画；系统光标替换仅在桌面宿主模式生效）。

---

## 项目结构

```text
mijing-xingyi/
├── app/                      # 前端页面、场景、特效与音频资源
│   ├── index.html            # Three.js 主场景、控制台、预设与更新 UI
│   ├── bgm.js                # M4A 主题配乐直出引擎、AnalyserNode 律动与合成兜底
│   ├── fx.js / fx.css        # 鼠标光轨、星盘微准星、点击特效、碎屏退出与引导卡片
│   ├── audio/                # 4 套主题 M4A 成品配乐
│   └── vendor/               # 离线化 Three.js、addons、Tailwind CSS 与 Inter 字体
├── native/                   # C# (.NET Framework 4.8) 原生 WebView2 宿主
│   ├── Program.cs            # 入口、单实例、CLI 参数与光标恢复钩子
│   ├── HostContext.cs        # 托盘菜单、省电检测、更新调度与退出流程
│   ├── UpdateManager.cs      # GitHub Releases 自动更新与 SHA256 校验
│   ├── CursorManager.cs      # 黑曜鎏金系统光标应用与还原
│   ├── WallpaperHost.cs      # 桌面图标层之下挂载与拓扑自检
│   ├── InputForwarder.cs     # 自适应轮询、拖拽/滚轮转发与热区判断
│   ├── WheelHook.cs          # WH_MOUSE_LL 低级滚轮钩子
│   └── web/preload.js        # 注入页面的宿主通信桥与控制台状态机
├── installer/                # WiX 3.14 MSI 配置与黑金主题 WinForms 安装引导程序
├── scripts/                  # 构建、版本同步、冒烟测试与性能采样脚本
│   ├── build-native.ps1      # 构建原生宿主 dist\秘境星仪\
│   ├── build-we.js           # 构建 Wallpaper Engine 包 dist-we\
│   ├── build-msi.ps1         # 打包 MSI 安装包
│   ├── build-setup.ps1       # 构建内嵌 MSI 的 EXE 安装向导
│   ├── verify-setup.js       # 核验 EXE 内嵌 MSI 与独立 MSI 一致性
│   └── sync-version.js       # 7 文件版本号单一事实源同步与校验
├── 主题配乐/                  # 中文命名主题配乐源文件
├── .github/workflows/        # GitHub Actions Windows 自动构建与发布工作流
└── docs/                     # 规格文档与截图存档
```

---

## 从源码构建

### 常用命令

```powershell
# 语法检查
node --check app/bgm.js

# 构建 Windows 原生宿主（输出到 dist\秘境星仪\）
npm run build:native

# 构建 Wallpaper Engine 壁纸包（输出到 dist-we\）
npm run build:we

# 打包 MSI 与 EXE 安装引导程序并校验一致性
npm run build:msi
npm run build:setup
npm run verify:setup

# 版本号一致性校验 / 同步（单一事实源）
npm run check-version
npm run sync-version

# 冒烟测试与性能采样
npm run smoke
npm run smoke:update
npm run perf
```

### 发布工程化
- **单一事实源版本校验**：`scripts/sync-version.js` 校验/同步 `package.json` 及宿主清单、安装脚本等 7 处版本号，避免发版遗漏。
- **GitHub Actions 自动发布**：`.github/workflows/release.yml` 提供 Windows Runner 自动构建与发布流水线。

---

## 本地数据与日志

应用数据保存在 `%LOCALAPPDATA%\MijingXingyi\`，升级与卸载时默认保留：

- `WebView2\`：浏览器内核缓存与 `localStorage`（引导已读标记、控制台偏好等）
- `host.log`：宿主运行日志（常驻句柄，超过 512 KB 自动滚动）
- `install.log`：自动更新 `msiexec` 安装日志
- `cursor-setting.txt` & `cursors\`：系统光标开关与解压后的 `.cur` 资源
- `update-setting.txt` & `updates\`：更新设置、已下载 MSI 与 `SHA256SUMS.txt`

如需彻底清理，先退出「秘境星仪」并卸载，再手动删除上述目录即可。

---

## 许可

本项目以 [MIT License](package.json) 开源（仅作个人桌面美化与学习交流使用）。
