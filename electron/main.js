// 星轨 · 秘境星仪 — Electron 主进程
// 纯 CommonJS。默认启动即进入「壁纸模式」：窗口挂到 Windows 桌面壁纸层（Progman 子窗口，
// 位于桌面图标之下、系统壁纸之上），不占任务栏、不进 Alt-Tab、不抢焦点，桌面右键仍是系统菜单。
// 托盘（Tray）是唯一控制入口：交互模式切换、开机自启、重新加载、退出。
'use strict';

const { app, BrowserWindow, Menu, Tray, protocol, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const wallpaper = require('./wallpaper');

const APP_TITLE = '星轨 · 秘境星仪';
const ICON_PATH = path.join(__dirname, 'icon.ico');
const APP_ROOT = path.resolve(__dirname, '..', 'app');
const APP_ORIGIN = 'app://local';
const APP_URL = `${APP_ORIGIN}/index.html`;

// 壁纸窗口需要持续渲染（被遮挡/失焦/挂在桌面层时 Chromium 默认会节流或停画）。
// 必须在 app ready 之前设置。绝不能禁用 GPU / 硬件加速（desktop 层依赖 DComp 合成）。
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// 自定义标准安全协议：
//   - standard: 拥有正常的 origin（app://local），ES module / importmap 可正常加载
//   - secure:   视为安全上下文
//   - supportFetchAPI / corsEnabled: 便于页面内 fetch 与模块跨路径加载
// 必须在 app ready 之前注册。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.hdr': 'application/octet-stream',
  '.exr': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/**
 * 将 app://local/<path> 映射到 app/ 目录下的文件，并防止路径穿越。
 * 返回 null 表示越界/非法路径。
 */
function resolveAppPath(requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'app:' || parsed.host !== 'local') return null;

  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  if (pathname === '/' || pathname === '') pathname = '/index.html';

  // 规范化后必须仍位于 APP_ROOT 内
  const target = path.resolve(APP_ROOT, '.' + pathname);
  if (target !== APP_ROOT && !target.startsWith(APP_ROOT + path.sep)) {
    return null;
  }
  return target;
}

/** 注册 app:// 协议处理器，把请求映射到本地 app/ 目录。 */
function registerAppProtocol() {
  protocol.handle('app', async (request) => {
    const filePath = resolveAppPath(request.url);
    if (!filePath) {
      return new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    try {
      const data = await fs.promises.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'content-type': mimeFor(filePath),
          'cache-control': 'no-cache',
        },
      });
    } catch (err) {
      const status = err && err.code === 'ENOENT' ? 404 : 500;
      return new Response(status === 404 ? 'Not Found' : 'Internal Error', {
        status,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
  });
}

/** 只在 http/https 时交给系统浏览器打开，其它协议一律忽略。 */
function openExternalIfSafe(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      shell.openExternal(url).catch(() => {});
    }
  } catch {
    // 非法 URL，忽略
  }
}

/** 允许的站内 URL：自定义 app:// 协议与本地 file://（开发调试用）。 */
function isInternalUrl(url) {
  return (
    typeof url === 'string' &&
    (url.startsWith(APP_ORIGIN + '/') || url === APP_ORIGIN || url.startsWith('file://'))
  );
}

// ---- 运行状态 ----
let tray = null;
let trayClickTimer = null;
let wallpaperWin = null;
let interactiveWin = null;
let interactiveMode = false;
let isQuitting = false;
let verifyTimer = null;
let rebuildTimer = null;
let wallpaperAttached = false;

const VERIFY_INTERVAL_MS = 4000;

const BASE_WEB_PREFERENCES = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

/** 导航安全策略：禁止页面打开新窗口 / 顶层导航离开本地页面；外部 http(s) 交给系统浏览器。 */
function protectWebContents(win) {
  const wc = win.webContents;

  wc.setWindowOpenHandler(({ url }) => {
    if (!isInternalUrl(url)) {
      openExternalIfSafe(url);
    }
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });
}

/** 交互窗口的应用级快捷键（无菜单栏）。壁纸窗口不挂：它不可聚焦，也不应被切换全屏。 */
function attachShortcuts(win) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const key = (input.key || '').toLowerCase();
    const ctrl = input.control || input.meta;

    if (key === 'f11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
      return;
    }

    if (ctrl && !input.alt && key === 'r') {
      event.preventDefault();
      win.webContents.reload();
      return;
    }

    if (ctrl && input.shift && key === 'i') {
      event.preventDefault();
      win.webContents.toggleDevTools();
      return;
    }

    if (key === 'escape' && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
    }
  });
}

// ---- 壁纸窗口 ----

function createWallpaperWindow() {
  if (isQuitting || wallpaperWin) return;

  // 初始位置取主屏 DIP 区域（透明窗口不可 resizable，且主屏可能有缩放）；
  // 真正的挂载矩形在 attach 时按主屏物理像素（GetSystemMetrics）设定。
  const { bounds } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: APP_TITLE,
    icon: ICON_PATH,
    webPreferences: {
      ...BASE_WEB_PREFERENCES,
      backgroundThrottling: false,
    },
  });

  wallpaperWin = win;
  wallpaperAttached = false;
  let attachTimer = null;
  let attachRetries = 0;

  const isCurrent = () =>
    wallpaperWin === win && !win.isDestroyed() && !isQuitting && !interactiveMode;

  const scheduleAttach = (delay) => {
    if (attachTimer) clearTimeout(attachTimer);
    attachTimer = setTimeout(() => {
      attachTimer = null;
      if (!isCurrent()) return;
      if (wallpaperAttached && wallpaper.verify(win).ok) return;
      try {
        const info = wallpaper.attach(win, { parent: 'progman' });
        const v = wallpaper.verify(win);
        wallpaperAttached = v.ok;
        console.log(
          '[wallpaper] attach ' +
            JSON.stringify({
              hostKind: info.hostKind,
              windowHwnd: info.windowHwnd,
              parent: info.parent,
              parentClass: info.parentClass,
              style: info.style,
              exStyle: info.exStyle,
              layered: info.layered,
              rect: info.rect,
              screen: info.screen,
              verifyOk: v.ok,
              reasons: v.reasons,
            })
        );
        if (!v.ok) {
          if (attachRetries < 10) {
            attachRetries += 1;
            scheduleAttach(800);
          } else if (isCurrent()) {
            // 多次挂载仍不达标（宿主可能已变化）：整体重建窗口再试
            scheduleRebuild();
          }
        }
      } catch (err) {
        console.error('[wallpaper] attach failed: ' + (err && err.message ? err.message : err));
        if (attachRetries < 20) {
          attachRetries += 1;
          scheduleAttach(1000);
        } else if (isCurrent()) {
          scheduleRebuild();
        }
      }
    }, delay);
  };

  win.once('ready-to-show', () => {
    if (win.isDestroyed() || wallpaperWin !== win) return;
    // 不激活、不抢焦点地显示，然后挂到桌面壁纸层
    win.showInactive();
    scheduleAttach(120);
  });

  win.on('closed', () => {
    if (attachTimer) {
      clearTimeout(attachTimer);
      attachTimer = null;
    }
    if (wallpaperWin === win) {
      wallpaperWin = null;
      wallpaperAttached = false;
    }
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[wallpaper] render-process-gone: ' + (details && details.reason));
    if (isCurrent()) scheduleRebuild();
  });

  win.webContents.on('did-fail-load', (_event, code, desc) => {
    console.error('[wallpaper] did-fail-load: ' + code + ' ' + desc);
    if (isCurrent()) {
      setTimeout(() => {
        if (isCurrent()) win.loadURL(APP_URL).catch(() => {});
      }, 1500);
    }
  });

  protectWebContents(win);
  win.loadURL(APP_URL).catch(() => {});
}

/** 销毁壁纸窗口并触发桌面重绘（避免残留最后帧）。 */
function destroyWallpaperWindow() {
  const win = wallpaperWin;
  wallpaperWin = null;
  wallpaperAttached = false;
  if (win && !win.isDestroyed()) {
    try {
      wallpaper.refreshDesktop();
    } catch {
      // 忽略
    }
    win.destroy();
    try {
      wallpaper.refreshDesktop();
    } catch {
      // 忽略
    }
  }
}

function stopVerifyLoop() {
  if (verifyTimer) {
    clearInterval(verifyTimer);
    verifyTimer = null;
  }
  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = null;
  }
}

/** 壁纸窗口失效（Explorer 重启、宿主变化、分辨率变化等）时延迟重建。 */
function scheduleRebuild() {
  if (isQuitting || interactiveMode || rebuildTimer) return;
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    if (isQuitting || interactiveMode) return;
    console.log('[wallpaper] rebuilding wallpaper window');
    destroyWallpaperWindow();
    createWallpaperWindow();
  }, 600);
}

/** 每 4s 用 Win32 自检挂载状态与矩形，失效则重建窗口。 */
function startVerifyLoop() {
  stopVerifyLoop();
  verifyTimer = setInterval(() => {
    if (isQuitting || interactiveMode) return;
    const win = wallpaperWin;
    if (!win || win.isDestroyed()) {
      console.warn('[wallpaper] verify failed: window missing');
      scheduleRebuild();
      return;
    }
    // 新建窗口尚未完成首次挂载：由 attach 流程负责重试，自检不介入
    if (!wallpaperAttached) return;
    const v = wallpaper.verify(win);
    const r = v.info && v.info.rect;
    const s = v.info && v.info.screen;
    const rectOk = !!(r && s && r.left === 0 && r.top === 0 && r.width === s.width && r.height === s.height);
    if (!v.ok || !rectOk) {
      console.warn(
        '[wallpaper] verify failed: ' +
          JSON.stringify({ reasons: v.reasons, rectOk, rect: r, screen: s, z: v.info && v.info.z })
      );
      scheduleRebuild();
    }
  }, VERIFY_INTERVAL_MS);
}

// ---- 交互窗口 ----

function createInteractiveWindow() {
  if (isQuitting || interactiveWin) return;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    resizable: true,
    backgroundColor: '#050508',
    autoHideMenuBar: true,
    title: APP_TITLE,
    icon: ICON_PATH,
    show: false,
    webPreferences: { ...BASE_WEB_PREFERENCES },
  });
  interactiveWin = win;

  win.once('ready-to-show', () => {
    if (win.isDestroyed() || interactiveWin !== win) return;
    win.show();
    win.focus();
  });

  // 关闭交互窗口 = 回到壁纸模式（销毁普通窗口，重建壁纸窗口）
  win.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    setInteractiveMode(false);
  });

  win.on('closed', () => {
    if (interactiveWin === win) interactiveWin = null;
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[interactive] render-process-gone: ' + (details && details.reason));
    if (interactiveWin === win && !win.isDestroyed() && !isQuitting) {
      win.webContents.reload();
    }
  });

  protectWebContents(win);
  attachShortcuts(win);

  win.loadURL(APP_URL).catch(() => {});
}

/** 在壁纸模式与交互模式间切换：销毁旧窗口、新建另一种窗口（创建期属性不可靠，重建最稳）。 */
function setInteractiveMode(enabled) {
  if (isQuitting) return;
  const target = !!enabled;
  if (target === interactiveMode) {
    updateTrayMenu();
    return;
  }
  interactiveMode = target;

  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = null;
  }

  if (target) {
    // 壁纸 → 交互：摘掉壁纸窗口，新建可交互普通窗口
    destroyWallpaperWindow();
    const win = interactiveWin;
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    } else {
      createInteractiveWindow();
    }
  } else {
    // 交互 → 壁纸：销毁普通窗口，重建壁纸窗口并重新挂载
    const win = interactiveWin;
    interactiveWin = null;
    if (win && !win.isDestroyed()) win.destroy();
    createWallpaperWindow();
  }

  console.log('[mode] ' + (interactiveMode ? 'interactive' : 'wallpaper'));
  updateTrayMenu();
}

function toggleInteractiveMode() {
  setInteractiveMode(!interactiveMode);
}

// ---- 托盘 ----

function loginItemOptions() {
  return { path: process.execPath, args: [] };
}

function isLoginItemEnabled() {
  try {
    return !!app.getLoginItemSettings(loginItemOptions()).openAtLogin;
  } catch {
    return false;
  }
}

function setLoginItem(enabled) {
  const want = !!enabled;
  try {
    app.setLoginItemSettings({ openAtLogin: want, ...loginItemOptions() });
  } catch (err) {
    console.error('[tray] setLoginItemSettings failed: ' + (err && err.message ? err.message : err));
  }
  const actual = isLoginItemEnabled();
  if (actual !== want) {
    // 常见于安全软件拦截未签名程序写 Run 键：如实记录，避免菜单勾选与实际不符
    console.warn(
      '[tray] login item: not applied (want=' + want + ' actual=' + actual + ') exe=' + process.execPath
    );
  } else {
    console.log('[tray] login item: ' + (actual ? 'enabled' : 'disabled') + ' exe=' + process.execPath);
  }
  updateTrayMenu();
  return actual;
}

/** 启动时若已启用开机自启，刷新为当前 exe 路径（升级/移动后仍有效）。 */
function syncLoginItemPath() {
  try {
    if (isLoginItemEnabled()) {
      app.setLoginItemSettings({ openAtLogin: true, ...loginItemOptions() });
    }
  } catch {
    // 忽略
  }
}

function reloadCurrent() {
  const win = interactiveMode ? interactiveWin : wallpaperWin;
  if (win && !win.isDestroyed()) {
    console.log('[tray] reload ' + (interactiveMode ? 'interactive' : 'wallpaper'));
    win.webContents.reload();
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const menu = Menu.buildFromTemplate([
    {
      label: '交互模式',
      type: 'checkbox',
      checked: interactiveMode,
      click: (item) => setInteractiveMode(!!item.checked),
    },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: isLoginItemEnabled(),
      click: (item) => setLoginItem(!!item.checked),
    },
    { type: 'separator' },
    { label: '重新加载', click: () => reloadCurrent() },
    { type: 'separator' },
    { label: '退出', click: () => quitApp() },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  tray = new Tray(ICON_PATH);
  tray.setToolTip(APP_TITLE);

  // 单击：稍作延迟弹出菜单（与双击区分）；双击：切换交互模式；右键：立即弹菜单
  tray.on('click', () => {
    if (trayClickTimer) return;
    trayClickTimer = setTimeout(() => {
      trayClickTimer = null;
      if (tray && !tray.isDestroyed()) {
        console.log('[tray] click -> popup menu');
        tray.popUpContextMenu();
      }
    }, 500);
  });

  tray.on('right-click', () => {
    if (trayClickTimer) {
      clearTimeout(trayClickTimer);
      trayClickTimer = null;
    }
    if (tray && !tray.isDestroyed()) {
      console.log('[tray] right-click -> popup menu');
      tray.popUpContextMenu();
    }
  });

  tray.on('double-click', () => {
    console.log('[tray] double-click');
    if (trayClickTimer) {
      clearTimeout(trayClickTimer);
      trayClickTimer = null;
    }
    toggleInteractiveMode();
  });

  updateTrayMenu();
}

function quitApp() {
  if (isQuitting) return;
  isQuitting = true;
  stopVerifyLoop();
  if (trayClickTimer) {
    clearTimeout(trayClickTimer);
    trayClickTimer = null;
  }
  const iw = interactiveWin;
  interactiveWin = null;
  if (iw && !iw.isDestroyed()) iw.destroy();
  destroyWallpaperWindow();
  if (tray && !tray.isDestroyed()) {
    try {
      tray.destroy();
    } catch {
      // 忽略
    }
  }
  tray = null;
  app.quit();
}

// ---- 单实例 ----

function handleSecondInstance() {
  console.log('[single-instance] second launch detected (mode=' + (interactiveMode ? 'interactive' : 'wallpaper') + ')');
  if (interactiveMode) {
    const win = interactiveWin;
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    } else {
      createInteractiveWindow();
    }
    return;
  }
  // 壁纸模式：不重复开壁纸，仅弹出托盘提示（系统通知）
  if (tray && !tray.isDestroyed()) {
    try {
      tray.displayBalloon({
        iconType: 'info',
        title: APP_TITLE,
        content: '已在桌面壁纸层运行。双击托盘图标可切换到交互模式。',
      });
    } catch {
      // 忽略
    }
  }
}

// 测试钩子：仅当环境变量 XG_TEST_HOOK=1 时暴露状态与操作入口，供自动化验证；
// 正常使用（未设置该环境变量）时不生效。
if (process.env.XG_TEST_HOOK === '1') {
  global.__xgTest = {
    getState: () => ({
      interactiveMode,
      wallpaperWindow: !!wallpaperWin && !wallpaperWin.isDestroyed(),
      interactiveWindow: !!interactiveWin && !interactiveWin.isDestroyed(),
      isQuitting,
      loginItem: isLoginItemEnabled(),
      wallpaperVerify:
        wallpaperWin && !wallpaperWin.isDestroyed() ? wallpaper.verify(wallpaperWin) : null,
      wallpaperRect:
        wallpaperWin && !wallpaperWin.isDestroyed()
          ? wallpaper.getWindowRect(wallpaper.getHwnd(wallpaperWin))
          : null,
    }),
    setInteractiveMode,
    toggleInteractiveMode,
    setLoginItem,
    isLoginItemEnabled,
    reloadCurrent,
    handleSecondInstance,
    quitApp,
  };
}

// 单实例锁：重复启动时提示/聚焦已有实例
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    handleSecondInstance();
  });

  // 去掉默认菜单栏
  Menu.setApplicationMenu(null);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerAppProtocol();
    syncLoginItemPath();
    createTray();
    // 默认启动即壁纸模式
    createWallpaperWindow();
    startVerifyLoop();

    app.on('activate', () => {
      if (isQuitting) return;
      if (BrowserWindow.getAllWindows().length === 0) {
        if (interactiveMode) createInteractiveWindow();
        else createWallpaperWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopVerifyLoop();
    if (trayClickTimer) {
      clearTimeout(trayClickTimer);
      trayClickTimer = null;
    }
  });

  app.on('will-quit', () => {
    // 退出后强制桌面重绘，避免残影
    try {
      wallpaper.refreshDesktop();
    } catch {
      // 忽略
    }
  });

  // 保持托盘常驻：非退出流程不因窗口关闭而退出
  app.on('window-all-closed', () => {
    if (isQuitting) app.quit();
  });
}
