# 秘境星仪 · 3D 动态桌面壁纸

将 Three.js 打造的「星轨 · 秘境星仪」3D 互动场景完全离线化，封装为轻量级 **Windows x64 原生桌面应用**（C# .NET Framework 4.8 + 系统 WebView2 运行时），同时支持导出为 **Wallpaper Engine** 壁纸包。

启动后以**桌面壁纸模式**常驻运行：铺满主屏、位于桌面图标之下、不占任务栏、不进 Alt-Tab，桌面图标点击、双击、右键菜单均不受影响。当前版本 **`v2.5.0`**。

## 效果预览

![控制台浮现（v2.5.0）](docs/screenshots/console-preview.png)

更多截图：[默认视角](docs/screenshots/drag-before.png) · [拖拽旋转后](docs/screenshots/drag-after.png) · [滚轮放大](docs/screenshots/wheel-in.png) · [滚轮缩小](docs/screenshots/wheel-out.png)。

## 核心特性

- **四套主题与氛围预设**：黑曜鎏金、苍穹秘银、秘境翡翠、虚空紫晶，平滑色彩插值过渡；内置「静谧深空 / 圣物觉醒 / 极简低扰」3 套一键预设与首次启动 3 步引导卡片。
- **3D 层次与交互特效**：双层菲涅尔中心球体、多环蚀刻刻度、发丝星轨与天空盒 LUT 噪声雾；独立画布承载主题色鼠标光轨、旋转微准星与点击星火；桌面端支持内嵌黑曜鎏金系统光标（退出/异常自动还原，或 `--restore-cursors` 手动恢复）与托盘碎屏退出动画。
- **主题配乐与音画律动**：内置 4 套主题专属 M4A 原声配乐（`app/audio/`，约 1.9 MiB/首），`AnalyserNode` 驱动 3D 音画律动；保留机械钟表擒纵滴答声独立开关，加载异常自动回退合成环境音，锁屏/休眠自动淡出。
- **低功耗与完全离线**：60 fps 封顶与 DPR 1.5 上限、前台全屏/最大化/电池/锁屏自动暂停渲染与自适应输入轮询；Three.js、Tailwind CSS、字体与音频全离线打包（仅自动更新检查访问 GitHub Releases）。
- **静默自动更新与系统托盘**：默认每 24 小时检查 GitHub Releases，下载 MSI 并经 `SHA256SUMS.txt` 校验后无感升级；托盘菜单提供开机自启、光标、省电策略、更新检查、重载与退出。

## 系统要求

Windows 10 / 11 x64，系统自带 .NET Framework 4.8 与 Microsoft Edge WebView2 Runtime（缺失时启动会自动提示）。

## 下载与安装

前往仓库 Releases 页面下载（`v2.5.0` 安装包约 9.2 MiB，当前用户安装，无需管理员权限）：

- **`秘境星仪-2.5.0-x64-安装.exe`（推荐）**：黑金星轨安装向导，支持自定义安装目录（默认 `%LOCALAPPDATA%\Programs\秘境星仪`，亦支持命令行 `INSTALLDIR=D:\路径`）。
- **`秘境星仪-2.5.0-x64.msi`**：标准 WiX 中文安装包，适合静默部署；沿用固定 `UpgradeCode` 可直接覆盖升级旧版并保留用户数据。
- **Wallpaper Engine 壁纸包**：Releases 同步提供 `dist-we` 压缩包。

```powershell
# 静默安装 / 卸载
.\release\秘境星仪-2.5.0-x64-安装.exe /quiet /norestart
msiexec /x {3A7211AA-D9DA-4960-92E4-5D1471E57A9C} /qn
```

> 安装包未做代码签名，首次运行如遇 SmartScreen 提示，点击「更多信息 → 仍要运行」即可。

## 使用说明

| 操作 | 说明 |
| --- | --- |
| 桌面空白处左键拖动 / 滚轮 | 旋转球体与星环 / 缩放视角 |
| 鼠标移至屏幕右下角 | 唤出「秘境星仪控制台」（移开约 1.8 秒自动淡出） |
| 控制台开关 | 切换主题、氛围预设、星仪配乐、滴答声、低占用、鎏金光标及 `?` 引导 |
| 托盘图标单击 / 右键 | 开机自启、光标、省电策略、更新检查、重新加载、碎屏退出 |
| CLI 参数 | `--restore-cursors` 恢复系统光标；`--check-update` 输出 JSON 更新状态 |

> 也可直接用浏览器打开 `app/index.html` 预览画面与音频（`Ctrl+Shift+E` 预览碎屏动画）。

## 项目结构与源码构建

```text
mijing-xingyi/
├── app/                # Three.js 场景、bgm.js 配乐引擎、fx.js 特效、4 套 M4A 音频与离线依赖
├── native/             # C# (.NET 4.8) 原生 WebView2 宿主、托盘、自动更新、光标与桌面挂载
├── installer/          # WiX 3.14 MSI 配置与黑金主题 WinForms 安装引导程序
├── scripts/            # 构建、7 文件版本号单一事实源同步、冒烟测试与性能采样脚本
└── docs/               # 规格文档与截图存档
```

```powershell
npm run build:native      # 构建 Windows 原生宿主（dist\秘境星仪\）
npm run build:we          # 构建 Wallpaper Engine 壁纸包（dist-we\）
npm run build:msi         # 打包 MSI 安装包
npm run build:setup       # 打包内嵌 MSI 的 EXE 安装向导
npm run verify:setup      # 校验 EXE 与 MSI 一致性
npm run check-version     # 校验 7 处版本号一致性（sync-version 可自动同步）
npm run smoke             # 冒烟测试（另有 smoke:update / perf）
```

## 本地数据与许可

运行数据与日志保存于 `%LOCALAPPDATA%\MijingXingyi\`（含 `WebView2\`、`host.log`、`install.log`、光标与更新配置），卸载后如需彻底清理可手动删除该目录。

本项目以 [MIT License](package.json) 开源（仅作个人桌面美化与学习交流使用）。
