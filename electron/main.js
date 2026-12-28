// 星轨 · 秘境星仪 — Electron 主进程
// 纯 CommonJS，负责创建窗口、自定义 app:// 协议、菜单/快捷键、导航安全策略。
'use strict';

const { app, BrowserWindow, Menu, protocol, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_TITLE = '星轨 · 秘境星仪';
const ICON_PATH = path.join(__dirname, 'icon.ico');
const APP_ROOT = path.resolve(__dirname, '..', 'app');
const APP_ORIGIN = 'app://local';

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

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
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
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const wc = mainWindow.webContents;

  // 禁止页面通过 window.open / target=_blank 打开新窗口；
  // 外部 https 链接改用系统默认浏览器打开。
  wc.setWindowOpenHandler(({ url }) => {
    if (!isInternalUrl(url)) {
      openExternalIfSafe(url);
    }
    return { action: 'deny' };
  });

  // 禁止顶层导航离开本地页面。
  wc.on('will-navigate', (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });

  // 应用级快捷键（无菜单）：
  //   F11          切换窗口全屏
  //   Ctrl+R       重新加载页面
  //   Ctrl+Shift+I 打开/关闭 DevTools
  //   Esc          退出窗口全屏（页面内的 HTML 全屏由浏览器原生处理）
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const key = (input.key || '').toLowerCase();
    const ctrl = input.control || input.meta;

    if (key === 'f11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }

    if (ctrl && !input.alt && key === 'r') {
      event.preventDefault();
      wc.reload();
      return;
    }

    if (ctrl && input.shift && key === 'i') {
      event.preventDefault();
      wc.toggleDevTools();
      return;
    }

    if (key === 'escape' && mainWindow.isFullScreen()) {
      event.preventDefault();
      mainWindow.setFullScreen(false);
    }
  });

  // 通过自定义 app:// 协议加载，避免 file:// 下 ES module 被 CORS (origin 'null') 拦截
  mainWindow.loadURL(`${APP_ORIGIN}/index.html`);
}

// 单实例锁：重复启动时聚焦已有窗口
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });

  // 去掉默认菜单栏
  Menu.setApplicationMenu(null);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerAppProtocol();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  // Windows 行为：所有窗口关闭即退出应用
  app.on('window-all-closed', () => {
    app.quit();
  });
}
