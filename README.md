# 星轨 · 秘境星仪（Electron 桌面版）

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（单文件 Three.js 网页应用）离线化并封装为 Windows x64 MSI 安装包。启动后以**桌面壁纸模式**运行：铺满主屏、位于桌面图标下方、不占任务栏、不进 Alt-Tab，类似 Wallpaper Engine。

## 安装包

- 路径：`release/星轨秘境星仪-1.1.0-x64.msi`（约 123 MB）
- SHA256：`dcf785a2fcb829e177c620716302368e9bd6120345d549f6f29eb2dcaf7432aa`
- 效果截图：`release/wallpaper-preview.png`（真实桌面合成：图标在星仪之上、任务栏无本应用）

分享给好友时直接发送该 MSI 即可：

- 支持 Windows 10/11 x64，无需联网（Three.js、Tailwind、Inter 字体均已内置）。
- **未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」。
- 默认「仅为我安装」（普通用户，无需管理员权限）；安装完成后自动启动并直接成为桌面壁纸，桌面与开始菜单会创建「星轨 · 秘境星仪」快捷方式。
- 卸载：Windows 设置 → 应用 → 已安装的应用 → 星轨秘境星仪。

## 使用方式

启动后默认进入壁纸模式，桌面图标与右键菜单不受影响；系统托盘有「星轨 · 秘境星仪」图标作为控制入口。

| 托盘操作 | 作用 |
| --- | --- |
| 单击 / 右键 | 弹出菜单：交互模式、开机自启、重新加载、退出 |
| 双击 | 切换交互模式 |

- **交互模式**：把星仪切换为普通可交互窗口（出现在任务栏/Alt-Tab），可拖拽旋转、滚轮缩放、操作「秘境星仪控制台」（4 套主题、圆环数量、旋转速度、辉光强度、星云浓度、神秘能量强度、暂停 / 复位 / 全屏 / 导出 PNG）。关闭交互窗口即自动回到壁纸模式。
- **壁纸模式**：纯展示，不接收鼠标输入（桌面图标层在其上方）。
- **开机自启**：默认关闭。部分安全软件（如 360）可能拦截未签名程序写入启动项，此时勾选不会生效，菜单会按实际状态回显。
- **退出**：托盘菜单 → 退出，进程彻底结束，桌面恢复原壁纸。

交互窗口快捷键：F11 窗口全屏、Esc 退出全屏、Ctrl+R 重新加载、Ctrl+Shift+I 开发者工具。

## 目录结构

```
app/
  index.html          产物主页面（仅替换 CDN 引用为本地 vendor，内联逻辑未改动）
  vendor/             tailwindcss.js、three@0.169.0（build + addons）、Inter woff2 字体
electron/
  main.js             主进程：壁纸/交互模式调度、托盘、app:// 协议、导航安全、自检重建
  wallpaper.js        koffi 调用 Win32：raised/classic 桌面层探测、attach/detach/verify
  icon.ico            应用图标
build/icon.png        图标母版
scripts/
  gen-icon.py         程序化生成图标（Python + Pillow）
  smoke.js            CDP 冒烟测试（启动应用并检查 app:// 加载、无错误、canvas/WebGL、截图）
package.json          electron-builder 配置（msi x64、简体中文向导、koffi 解包）
release/              构建输出（已 git 忽略）
```

## 实现要点

### 桌面壁纸层挂载（`electron/wallpaper.js`）

Windows 11 24H2+（含本机 26H2 build 26300）的桌面是 raised 拓扑：`Progman` 带 `WS_EX_NOREDIRECTIONBITMAP`，其子窗口为 `SHELLDLL_DefView`（图标层）与全屏 `WorkerW`（系统壁纸层）。

- 通过 `koffi`（N-API 预编译，打包时 `asarUnpack` 解包）调用 `user32.dll`。
- 壁纸窗口以 `transparent:true`、frameless、`focusable:false`、`skipTaskbar:true`、`thickFrame:false` 创建；`showInactive()` 后改样式为 `WS_CHILD + WS_EX_LAYERED(alpha 255) + WS_EX_TOOLWINDOW + WS_EX_NOACTIVATE`，`SetParent` 到 `Progman`，`SetWindowPos` 插到 `SHELLDLL_DefView` 正下方、系统 `WorkerW` 之上。
- 仅在缺少全尺寸 `WorkerW` 时才发 `0x052C (0xD, 1)` 触发生成（层已存在时重发会导致 Explorer 重建并销毁窗口）；旧版 classic 拓扑（Win10 / Win11 ≤23H2）走顶层 `WorkerW` 分支。
- 启动开关关闭遮挡节流（`CalculateNativeWinOcclusion` 等），但**不禁用 GPU**（raised 层依赖 DComp）；每 4 秒用 Win32 自检父窗口/样式/z 序，失效自动重建。
- 交互模式直接销毁壁纸窗口并新建普通窗口；关闭后重建壁纸窗口。

### 离线化与 `app://`

页面使用 ES module + importmap。直接 `file://` 加载时 Chromium 会以 CORS（origin `null`）拦截模块，导致白屏。主进程通过 `protocol.registerSchemesAsPrivileged` + `protocol.handle('app', ...)` 将 `app://local/...` 映射到 `app/` 目录（含路径穿越防护与 MIME 映射），窗口加载 `app://local/index.html`，未降低 `webSecurity`。

安全基线：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，禁止窗口打开与外部导航（http/https 交给系统浏览器），单实例锁。

## 重新构建

前置：Node.js 18+（本机 v26）。

```powershell
npm install
npm run dist:msi     # 输出 release/星轨秘境星仪-<version>-x64.msi
npm start            # 开发态运行
node scripts/smoke.js --exe "release/win-unpacked/星轨秘境星仪.exe"   # 冒烟测试
```

首次构建 electron-builder 会自动下载 Electron 与 WiX 工具链；国内网络可设置镜像：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
```

调试时设置环境变量 `XG_TEST_HOOK=1` 可启用主进程测试钩子（正常启动不生效）。

## 已知说明

- 仅铺主显示器，多屏不铺；壁纸模式下无效的鼠标交互需切交互模式。
- 壁纸模式下页面自带「秘境星仪控制台」面板仍显示在桌面上（属原页面内容，未改动）。
- 开机自启在部分安全软件（如 360）环境下可能被拦截。
- 安装向导为 WiX 内置简体中文界面（`msi.additionalLightArgs: ["-cultures:zh-cn"]`），否则 WiX 4 会因中文产品名在 1252 代码页下报 `LGHT0311`。
- Tailwind 使用 Play CDN 脚本本地副本，运行时会在控制台打印一条「不应用于生产环境」的提示，不影响功能。
- Inter 字体仅含拉丁子集，中文按原逻辑回退到系统字体（Microsoft YaHei 等）。
- 原始导出文件保留在提交历史首个 commit 中。
