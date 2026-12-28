# 秘境星仪（Electron 桌面版）

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（单文件 Three.js 网页应用）离线化并封装为 Windows x64 MSI 安装包，应用名统一为**秘境星仪**。启动后以**桌面壁纸模式**运行：铺满主屏、位于桌面图标下方、不占任务栏、不进 Alt-Tab，类似 Wallpaper Engine。

仓库：<https://github.com/ZTxxxx42/mijing-xingyi> · 发布页：<https://github.com/ZTxxxx42/mijing-xingyi/releases>

## 安装包

- 路径：`release/秘境星仪-1.3.1-x64.msi`（112,058,368 字节，约 107 MB）
- SHA256：`08B2233B704E151E5F09577F6ADE294D30BF639F24221FE20BBB0A977939E632`
- 效果截图：`docs/screenshots/console-preview.png`（控制台浮现）、`drag-before.png` / `drag-after.png`（拖拽旋转前后）、`wheel-in.png` / `wheel-out.png`（滚轮缩放）

![控制台浮现](docs/screenshots/console-preview.png)

### v1.3.1 更新

- **全新黑金图标**：以壁纸的黑金风格重绘应用图标——暗金底上的浑天仪金环、刻度环与中央星核，替换原蓝色星球图标；安装包、exe、快捷方式与托盘均使用新图标（生成脚本 `scripts/gen-icon.py`）。
- **安装包瘦身约 13%**（129.2 MB → 112.1 MB）：
  - 仅保留 `zh-CN` / `en-US` 两个 Electron 语言包（`electronLanguages` + `afterPack` 钩子），裁剪其余 50 余个语言包；
  - 移除仅 WebGPU/D3D12 使用的 `dxcompiler.dll`（约 25 MB 未压缩，应用基于 WebGL，已冒烟测试通过）；
  - MSI 启用 WiX `-dcl:high`（LZX 高压缩）；许可证文件按合规要求保留。

分享给好友时直接发送该 MSI 即可：

- 支持 Windows 10/11 x64，无需联网（Three.js、Tailwind、Inter 字体均已内置）。
- **未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」。
- 默认「仅为我安装」（普通用户，无需管理员权限）；安装完成后自动启动并直接成为桌面壁纸，桌面与开始菜单会创建「秘境星仪」快捷方式。
- 卸载：Windows 设置 → 应用 → 已安装的应用 → 秘境星仪。

## 使用方式

启动后直接成为桌面壁纸，桌面图标与右键菜单不受影响；系统托盘有「秘境星仪」图标作为控制入口。展示与交互合一：

| 操作 | 作用 |
| --- | --- |
| 启动后 | 屏幕右下角出现「秘境星仪控制台」，约 4 秒后自动淡出 |
| 鼠标移到屏幕右下角 | 控制台缓慢浮现；移开约 1.8 秒后淡出；在面板上操作时保持显示 |
| 桌面空白处按住左键拖动 | 旋转球体与环，切换观察角度（桌面会同时出现系统原生拖拽选框） |
| 桌面空白处滚动滚轮 | 向上滚放大、向下滚缩小 |
| 桌面图标 | 照常使用桌面；图标始终位于壁纸之上，可正常点击/双击打开、右键弹出系统菜单 |
| 托盘单击 / 右键 | 弹出菜单：开机自启、重新加载、退出 |

- **控制台**：4 套主题、圆环数量、旋转速度、辉光强度、星云浓度、神秘能量强度、暂停 / 复位 / 全屏 / 导出。
- **输入范围**：拖拽与滚轮仅作用于桌面壁纸层——在任务栏、其他应用窗口或控制台面板上滚动不会缩放画面；拖拽旋转进行中不转发滚轮；轻点（位移未超过阈值的单击）会被忽略，不触发页面交互。
- **开机自启**：默认关闭。部分安全软件（如 360）可能拦截未签名程序写入启动项，此时勾选不会生效，菜单会按实际状态回显。
- **退出**：托盘菜单 → 退出，进程彻底结束，桌面恢复原壁纸。

## 目录结构

```
app/
  index.html          产物主页面（仅替换 CDN 引用为本地 vendor，内联逻辑未改动）
  vendor/             tailwindcss.js、three@0.169.0（build + addons）、Inter woff2 字体
electron/
  main.js             主进程：壁纸窗口调度、托盘、app:// 协议、导航安全、自检重建、测试钩子
  wallpaper.js        koffi 调用 Win32：raised/classic 桌面层探测、attach/detach/verify
  input.js            壁纸层输入转发：光标/左键 60Hz 轮询拖拽、uiohook 滚轮、桌面/面板命中判定
  preload.js          向页面注入右下角控制台的固定定位与自动淡隐/悬停浮现状态机
  icon.ico            应用图标
build/icon.png        图标母版
scripts/
  gen-icon.py         程序化生成黑金浑天仪图标（Python + Pillow → build/icon.png、electron/icon.ico）
  afterPack.js        打包后裁剪：仅保留 zh-CN/en-US 语言包，移除未使用的 dxcompiler.dll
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
### 壁纸层交互（`electron/input.js` + `electron/preload.js`）

壁纸窗口 `focusable:false` 且位于 `Progman` 之下，收不到正常鼠标事件，因此由主进程主动转发：

- **拖拽**：60Hz 轮询 `screen.getCursorScreenPoint()` 与 `GetAsyncKeyState(VK_LBUTTON)` 边沿，用 `WindowFromPoint` + `GetAncestor(GA_ROOT) == Progman` 判定光标在桌面层，再经 `webContents.sendInputEvent` 合成 `mouseDown/mouseMove/mouseUp` 驱动 OrbitControls；位移超过 3px 才视为拖拽。
- **滚轮**：`uiohook-napi`（N-API 预编译，打包时解包）监听全局滚轮；仅当 `WindowFromPoint` 命中桌面层且不在控制台面板矩形内时转发。Electron `mouseWheel.deltaY` 与页面 `WheelEvent.deltaY` 方向相反，转发时取负号。
- **控制台**：preload 以 `contextIsolation` 方式注入样式与状态机，将原页面「秘境星仪控制台」固定在右下角；启动可见 4 秒后自动淡出，鼠标进入右下热区（按 `workArea` 裁剪）浮现、离开 1.8 秒后隐藏，进行面板操作时保持显示；面板矩形经 IPC 上报主进程用于过滤输入。保留右下角圆形小按钮。

### 离线化与 `app://`

页面使用 ES module + importmap。直接 `file://` 加载时 Chromium 会以 CORS（origin `null`）拦截模块，导致白屏。主进程通过 `protocol.registerSchemesAsPrivileged` + `protocol.handle('app', ...)` 将 `app://local/...` 映射到 `app/` 目录（含路径穿越防护与 MIME 映射），窗口加载 `app://local/index.html`，未降低 `webSecurity`。

安全基线：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，禁止窗口打开与外部导航（http/https 交给系统浏览器），单实例锁。

## 重新构建

前置：Node.js 18+（本机 v26）。

```powershell
npm install
npm run dist:msi     # 输出 release/秘境星仪-<version>-x64.msi
npm start            # 开发态运行
node scripts/smoke.js --exe "release/win-unpacked/秘境星仪.exe"   # 冒烟测试
```

首次构建 electron-builder 会自动下载 Electron 与 WiX 工具链；国内网络可设置镜像：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
```

调试时设置环境变量 `XG_TEST_HOOK=1` 可启用主进程测试钩子（正常启动不生效）。

## 已知说明

- 仅铺主显示器，多屏不铺；控制台热区在底部任务栏区域不触发。
- 在桌面空白处拖拽旋转时，桌面会同时显示系统原生的拖拽选框（`Progman` 子窗口固有行为，不影响旋转）。
- 控制台「全屏」「导出」按钮在壁纸层中的实际效果以原页面逻辑为准。
- 开机自启在部分安全软件（如 360）环境下可能被拦截。
- 安装向导为 WiX 内置简体中文界面（`msi.additionalLightArgs: ["-cultures:zh-cn"]`），否则 WiX 4 会因中文产品名在 1252 代码页下报 `LGHT0311`。
- Tailwind 使用 Play CDN 脚本本地副本，运行时会在控制台打印一条「不应用于生产环境」的提示，不影响功能。
- Inter 字体仅含拉丁子集，中文按原逻辑回退到系统字体（Microsoft YaHei 等）。
- 原始 Gemini 导出文件保留在仓库 `docs/original-gemini-export.html`。
- 打包裁剪详见 `scripts/afterPack.js`：若后续引入 WebGPU 功能，需移除此处的 `dxcompiler.dll` 删除逻辑；如需其他语言界面，在 `package.json` 的 `electronLanguages` 中追加对应语言。
