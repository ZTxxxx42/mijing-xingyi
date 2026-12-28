// 星轨 · 秘境星仪 — Electron 主进程
// 纯 CommonJS。应用只有一种形态：窗口始终挂在 Windows 桌面壁纸层（Progman 子窗口，
// 位于桌面图标之下、系统壁纸之上），不占任务栏、不进 Alt-Tab、不抢焦点，桌面右键仍是系统菜单。
// 桌面层的鼠标拖拽旋转 / 滚轮缩放由本进程转发（electron/input.js + uiohook-napi），
// 右下角控制台由 preload 注入（显示/自动淡化/悬停浮现）。托盘（Tray）保留：开机自启、重新加载、退出。
'use strict';

const { app, BrowserWindow, Menu, Tray, protocol, shell, screen, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const wallpaper = require('./wallpaper');
const { createInputForwarder } = require('./input');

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
let isQuitting = false;
let verifyTimer = null;
let rebuildTimer = null;
let wallpaperAttached = false;
let wheelHook = null;
let wheelHookActive = false;

const VERIFY_INTERVAL_MS = 4000;

const BASE_WEB_PREFERENCES = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  preload: path.join(__dirname, 'preload.js'),
};

// 壁纸层鼠标输入转发器：仅在窗口已挂载（attached）且未退出时轮询
const input = createInputForwarder({
  getWindow: () => wallpaperWin,
  canPoll: () => wallpaperAttached && !isQuitting && !!wallpaperWin && !wallpaperWin.isDestroyed(),
});

// ---- 全局滚轮钩子（uiohook-napi，N-API 预编译）----
// 壁纸窗口收不到真实鼠标事件；滚轮是离散事件无法轮询，故用全局低级钩子监听。
// 只转发到壁纸页面（光标位于桌面层时），其它应用/任务栏上的滚轮不受影响。

function startWheelHook() {
  if (wheelHookActive) return;
  try {
    const { uIOhook } = require('uiohook-napi');
    if (!uIOhook) throw new Error('uIOhook unavailable');
    uIOhook.on('wheel', (e) => {
      // direction: 3 = 垂直滚轮；rotation: 刻度（向上滚为负 → 拉近，向下滚为正 → 拉远）
      if (!e || e.direction !== 3 || !e.rotation) return;
      input.handleWheel(e.rotation);
    });
    uIOhook.start();
    wheelHook = uIOhook;
    wheelHookActive = true;
    console.log('[wheel] global wheel hook started');
  } catch (err) {
    wheelHookActive = false;
    console.error('[wheel] hook start failed: ' + (err && err.message ? err.message : err));
  }
}

function stopWheelHook(reason) {
  if (!wheelHookActive || !wheelHook) return;
  wheelHookActive = false;
  try {
    wheelHook.stop();
  } catch (err) {
    console.error('[wheel] hook stop failed: ' + (err && err.message ? err.message : err));
  }
  console.log('[wheel] hook stopped' + (reason ? ' (' + reason + ')' : ''));
}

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

// ---- 壁纸窗口 ----

/** 通知 preload：壁纸窗口已在桌面层可见，开始控制台自动淡化倒计时。 */
function sendShown(win) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('xg:shown');
  } catch {
    // 忽略
  }
}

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

  const isCurrent = () => wallpaperWin === win && !win.isDestroyed() && !isQuitting;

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
        if (v.ok) {
          input.start();
          sendShown(win);
        } else {
          input.stop('attach-unverified');
        }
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
      input.stop('window-closed');
      input.resetPanelState();
    }
  });

  // 页面重新加载/崩溃重载：preload 重新初始化，清空旧的控制台命中区域与按下状态
  win.webContents.on('did-start-loading', () => {
    input.resetPanelState();
  });

  // reload 完成且窗口仍处于已挂载状态：通知 preload 从此刻起重新计时自动淡化
  win.webContents.on('did-finish-load', () => {
    if (isCurrent() && wallpaperAttached) sendShown(win);
  });

  // 控制台状态日志与页面错误输出到主进程日志（便于排查）
  win.webContents.on('console-message', (event) => {
    const msg = event && typeof event.message === 'string' ? event.message : '';
    const lvl = event && event.level;
    if (!msg) return;
    if (msg.startsWith('[xg-console]') || msg.startsWith('[xg-input]')) {
      console.log('[renderer] ' + msg);
    } else if (lvl === 'error') {
      console.log('[renderer:error] ' + msg);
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
  input.stop('destroy');
  input.resetPanelState();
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
  if (isQuitting || rebuildTimer) return;
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    if (isQuitting) return;
    console.log('[wallpaper] rebuilding wallpaper window');
    destroyWallpaperWindow();
    createWallpaperWindow();
  }, 600);
}

/** 每 4s 用 Win32 自检挂载状态与矩形，失效则重建窗口。 */
function startVerifyLoop() {
  stopVerifyLoop();
  verifyTimer = setInterval(() => {
    if (isQuitting) return;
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
  const win = wallpaperWin;
  if (win && !win.isDestroyed()) {
    console.log('[tray] reload wallpaper');
    win.webContents.reload();
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const menu = Menu.buildFromTemplate([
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
  tray.setToolTip(APP_TITLE + '（壁纸层运行中，鼠标移到右下角可显示控制台）');

  // 单击：稍作延迟弹出菜单；右键：立即弹菜单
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

  updateTrayMenu();
}

function quitApp() {
  if (isQuitting) return;
  isQuitting = true;
  stopVerifyLoop();
  stopWheelHook('quit');
  if (trayClickTimer) {
    clearTimeout(trayClickTimer);
    trayClickTimer = null;
  }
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
  console.log('[single-instance] second launch detected');
  // 不重复开壁纸，仅弹出托盘提示（系统通知）
  if (tray && !tray.isDestroyed()) {
    try {
      tray.displayBalloon({
        iconType: 'info',
        title: APP_TITLE,
        content: '已在桌面壁纸层运行。将鼠标移到屏幕右下角可显示控制台。',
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
      wallpaperWindow: !!wallpaperWin && !wallpaperWin.isDestroyed(),
      wallpaperAttached,
      isQuitting,
      loginItem: isLoginItemEnabled(),
      wheelHookActive,
      input: input.getState(),
      wallpaperVerify:
        wallpaperWin && !wallpaperWin.isDestroyed() ? wallpaper.verify(wallpaperWin) : null,
      wallpaperRect:
        wallpaperWin && !wallpaperWin.isDestroyed()
          ? wallpaper.getWindowRect(wallpaper.getHwnd(wallpaperWin))
          : null,
    }),
    evalPage: (code) => {
      const win = wallpaperWin;
      if (!win || win.isDestroyed()) return Promise.reject(new Error('no wallpaper window'));
      return win.webContents.executeJavaScript(String(code), true);
    },
    capturePageTo: async (file) => {
      const win = wallpaperWin;
      if (!win || win.isDestroyed()) throw new Error('no wallpaper window');
      const img = await win.webContents.capturePage();
      fs.writeFileSync(String(file), img.toPNG());
      return { ok: true, size: img.getSize(), file: String(file) };
    },
    toPhysical: (x, y) => screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(y) }),
    cursorDip: () => screen.getCursorScreenPoint(),
    primaryDisplay: () => {
      const d = screen.getPrimaryDisplay();
      return { bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor };
    },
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

    // preload 同步获取主屏工作区（用于控制台摆放）
    ipcMain.on('xg:env', (event) => {
      const d = screen.getPrimaryDisplay();
      event.returnValue = { bounds: d.bounds, workArea: d.workArea };
    });
    // preload 上报控制台可见性 / 命中区域 / 热区
    ipcMain.on('xg:state', (_event, msg) => {
      input.updatePanelState(msg);
    });

    syncLoginItemPath();
    createTray();
    // 应用只有一种形态：始终在桌面壁纸层运行
    createWallpaperWindow();
    startVerifyLoop();
    startWheelHook();

    app.on('activate', () => {
      if (isQuitting) return;
      if (BrowserWindow.getAllWindows().length === 0) {
        createWallpaperWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopVerifyLoop();
    stopWheelHook('before-quit');
    input.stop('before-quit');
    if (trayClickTimer) {
      clearTimeout(trayClickTimer);
      trayClickTimer = null;
    }
  });

  app.on('will-quit', () => {
    stopWheelHook('will-quit');
    input.stop('will-quit');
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
