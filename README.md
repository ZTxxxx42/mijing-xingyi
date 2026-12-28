# 星轨 · 秘境星仪（Electron 桌面版）

将 Gemini Canvas 产物「星轨 · 秘境星仪 3D 动态壁纸」（单文件 Three.js 网页应用）离线化并封装为 Windows x64 MSI 安装包。

## 安装包

- 路径：`release/星轨秘境星仪-1.0.0-x64.msi`（约 122 MB）
- SHA256：`5502727f497095f511b71fbe08da20f656e255f31aa6428e73688091350e6e23`

分享给好友时直接发送该 MSI 即可：

- 支持 Windows 10/11 x64，无需联网（Three.js、Tailwind、Inter 字体均已内置）。
- **未做代码签名**：首次运行安装包时 SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」。
- 默认「仅为我安装」（普通用户，无需管理员权限）；安装完成后自动启动，并在桌面与开始菜单创建「星轨 · 秘境星仪」快捷方式。
- 卸载：Windows 设置 → 应用 → 已安装的应用 → 星轨秘境星仪。

## 功能与快捷键

3D 秘境星仪场景 + 毛玻璃控制台：4 套主题、圆环数量、旋转速度、辉光强度、星云浓度、神秘能量强度、暂停 / 复位 / 退出 / 导出 PNG。

| 快捷键 | 作用 |
| --- | --- |
| 鼠标拖拽 / 滚轮 | 旋转视角 / 缩放 |
| F11 | 切换窗口全屏 |
| Esc | 退出全屏 |
| Ctrl+R | 重新加载 |
| Ctrl+Shift+I | 开发者工具 |

## 目录结构

```
app/
  index.html          产物主页面（仅替换 CDN 引用为本地 vendor，内联逻辑未改动）
  vendor/             tailwindcss.js、three@0.169.0（build + addons）、Inter woff2 字体
electron/
  main.js             主进程：app:// 自定义协议、窗口、导航安全策略、快捷键
  icon.ico            应用图标
build/icon.png        图标母版
scripts/
  gen-icon.py         程序化生成图标（Python + Pillow）
  smoke.js            CDP 冒烟测试（启动应用并检查 app:// 加载、无错误、canvas/WebGL、截图）
package.json          electron-builder 配置（msi x64、简体中文向导）
release/              构建输出（已 git 忽略）
```

## 为什么用自定义 `app://` 协议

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

## 已知说明

- 安装向导为 WiX 内置简体中文界面（`msi.additionalLightArgs: ["-cultures:zh-cn"]`），否则 WiX 4 会因中文产品名在 1252 代码页下报 `LGHT0311`。
- Tailwind 使用 Play CDN 脚本本地副本，运行时会在控制台打印一条「不应用于生产环境」的提示，不影响功能。
- Inter 字体仅含拉丁子集，中文按原逻辑回退到系统字体（Microsoft YaHei 等）。
- 原始导出文件保留在提交历史首个 commit 中。
