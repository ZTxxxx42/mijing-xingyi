#!/usr/bin/env node
/**
 * 冒烟测试（原生宿主版 2.3.0）：启动 dist\秘境星仪\秘境星仪.exe，通过 CDP 验证：
 *   - 页面以 https://app.local/index.html 加载、标题正确
 *   - reload 后 preload 仍被注入（文档创建脚本），无 JS 异常 / console error / log error
 *   - 无网络失败、无 4xx/5xx 响应，favicon.ico 返回 200
 *   - canvas 存在且尺寸与视口/DPI 匹配，WebGL 版本非空
 *   - #control-panel 控制台面板存在且含「控制台」文案
 *   - 运行时特效层就绪：__MJ_FX__ API 存在、#mj-fx-canvas 不拦截输入、页面 canvas 共 2 个
 *   - 主题驱动星盘自定义光标：--mj-cursor / --mj-cursor-pointer 为 SVG 且随 setTheme 换色并恢复
 *   - 原生宿主模式不全局隐藏系统鼠标（无 mj-custom-cursor 类，body/html 计算 cursor 不为 none）
 *   - 黑曜鎏金视觉与交互：#desktop-toggles 内 #btn-cursor / #btn-perf 初始 active 与 aria-pressed 正确；
 *     #mj-vignette 暗角存在且不拦截输入（radial-gradient at 55% 48% + body.mj-exiting 淡出规则）；
 *     window.__MJ_CONFIG__ 覆写参数（centerXRatio 0.54–0.56 / centerYOffsetRatio -0.06–0.08 /
 *     outerScale 0.92–0.95）与默认暗角中心在范围内；__MJ_FX__.pointer 为 {x,y,inside} 且 onCursor 更新正确
 *   - 宿主状态桥：__MJ_HOST__ 含 cursorEnabled/fullscreenApp 布尔字段、html.mj-fullscreen-app 与之一致；
 *     点击 #btn-cursor 翻转 cursorEnabled / .active / aria-pressed 并恢复，宿主回发 cursorSetting；
 *     点击 #btn-perf 切换 html.mj-power-off 并恢复；模拟全屏应用时低占用暂停渲染、退出后恢复
 *   - 测试隔离（MIJING_TEST_NO_SYSTEM_CURSOR=1）：日志含 test-mode skip-apply / skip-restore，无真实 apply 失败；
 *     宿主存活期间单独运行 exe --restore-cursors 验证 exit 0、无启动日志/弹窗且日志出现 restored reason=hard
 *   - 碎屏退出保护：__MJ_FX__.triggerExitShatter 为函数且测试过程中 body 未进入 mj-exiting（不在冒烟中真实退出）
 *   - 更新测试隔离（默认注入 MIJING_TEST_NO_UPDATE=1，绝不联网）：host.log 仅出现
 *     `[update] disabled (MIJING_TEST_NO_UPDATE=1)`，本轮日志不含 github.com/api.github.com/githubusercontent.com，
 *     页面 #update-section 不可见；静态 HTML 中更新区带 hidden（浏览器独立预览不显示更新区）
 *   - 更新 UI 合成事件探针（不依赖宿主）：派发 mj-update-status 覆盖 available/downloading/ready/error/disabled，
 *     校验标题/主按钮/副文案/进度条宽度/主按钮禁用态；显示时 #control-panel 高度增大且 #btn-toggle-ui 仍可命中，
 *     隐藏后高度复原；结束后恢复 disabled 快照
 *   - 截图保存到 release/smoke-preview-native.png
 *   - 结束时仅结束本次启动的进程树，兜底执行 --restore-cursors，确认无「秘境星仪」与本次 UDF 关联的
 *     msedgewebview2 残留；host.log 无 WARN/ERROR 且包含本轮光标日志
 *
 * 仅使用 Node 内置模块（spawn + env 注入 CDP 端口），无外部依赖。
 *
 * 用法：
 *   node scripts/smoke.js                 # 默认 exe + 端口 9333
 *   node scripts/smoke.js --exe <path>    # 覆盖 exe 路径
 *   node scripts/smoke.js --port 9334     # 覆盖 CDP 端口
 *
 * 也可被 scripts/perf.js require，复用启动/连接/清理等辅助函数。
 */
'use strict';

const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_EXE = path.join(ROOT, 'dist', '秘境星仪', '秘境星仪.exe');
const DEFAULT_PORT = 9333;
const HOST_PROCESS_NAME = '秘境星仪';
const APP_URL_PREFIX = 'https://app.local';
const EXPECTED_HREF = 'https://app.local/index.html';
const EXPECTED_TITLE = '秘境星仪 · 3D动态壁纸';
const SCREENSHOT_PATH = path.join(ROOT, 'release', 'smoke-preview-native.png');
// WebView2 用户数据目录（宿主固定为 %LOCALAPPDATA%\MijingXingyi\WebView2）
const UDF_DIR = path.join(process.env.LOCALAPPDATA || '', 'MijingXingyi', 'WebView2');
const HOST_LOG = path.join(process.env.LOCALAPPDATA || '', 'MijingXingyi', 'host.log');

const REQUIRED_CHECKS = [
  'hrefOk',
  'titleOk',
  'canvasPresent',
  'canvasSizeOk',
  'webglOk',
  'panelPresent',
  'panelTextOk',
  'preloadApplied',
  'fxApiOk',
  'fxCanvasOk',
  'fxCanvasCountOk',
  'fxCursorThemeOk',
  'fxCursorHostNoHideOk',
  'fxApiNamesOk',
  'togglesPresentOk',
  'togglesInitialStateOk',
  'vignetteOk',
  'layoutConfigOk',
  'fxPointerOk',
  'hostBridgeOk',
  'cursorToggleHostOk',
  'perfToggleOk',
  'fullscreenPauseOk',
  'exitShatterGuardOk',
  'cursorCliOk',
  'faviconOk',
  'noExceptions',
  'noConsoleErrors',
  'noLogErrors',
  'noFailedRequests',
  'noBadResponses',
  'screenshotOk',
  'cursorLogOk',
  'cursorTestModeLogOk',
  'cursorRestoreLogOk',
  'cursorCleanupOk',
  'updateIsolationOk',
  'updateUiProbeOk',
  'updatePanelLayoutOk',
  'updateBrowserHiddenOk',
  'cleanupOk',
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function nowMs() {
  return Number(process.hrtime.bigint() / 1000000n);
}

function truncate(s, max) {
  if (typeof s !== 'string') return '';
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// ---------------------------------------------------------------------------
// PowerShell 辅助（只读查询进程，UTF-8 输出）
// ---------------------------------------------------------------------------
function ps(script, timeout = 20000) {
  const prelude =
    "$ErrorActionPreference='SilentlyContinue';" +
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;" +
    "$ProgressPreference='SilentlyContinue';";
  const out = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', prelude + script],
    { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }
  );
  return out.replace(/^\uFEFF/, '');
}

/**
 * 查询当前「秘境星仪」宿主进程与关联本次 UDF 目录的 msedgewebview2 进程。
 * 仅查询，不结束任何进程。
 */
function getResiduals() {
  const script = [
    '$all = Get-CimInstance Win32_Process',
    `$h = @($all | Where-Object { $_.Name -eq '${HOST_PROCESS_NAME}.exe' })`,
    "$w = @($all | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -like '*MijingXingyi\\WebView2*' })",
    `'HOSTS:' + $h.Count`,
    "foreach ($p in $h) { 'HOST|' + [int]$p.ProcessId + '|' + [int]$p.ParentProcessId + '|' + [string]$p.ExecutablePath }",
    `'WEBVIEWS:' + $w.Count`,
    "foreach ($p in $w) { 'WV|' + [int]$p.ProcessId + '|' + [int]$p.ParentProcessId + '|' + [string]$p.CommandLine }",
  ].join('\n');
  const out = ps(script);
  const hosts = [];
  const webviews = [];
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('HOST|')) {
      const [, pid, ppid, exePath] = line.split('|');
      hosts.push({ pid: Number(pid), ppid: Number(ppid), path: exePath || '' });
    } else if (line.startsWith('WV|')) {
      const parts = line.split('|');
      webviews.push({ pid: Number(parts[1]), ppid: Number(parts[2]), commandLine: parts.slice(3).join('|') });
    }
  }
  return { hosts, webviews };
}

function readHostLogTail(maxLines = 20) {
  try {
    if (!fs.existsSync(HOST_LOG)) return { path: HOST_LOG, exists: false, lines: [] };
    const text = fs.readFileSync(HOST_LOG, 'utf8');
    const lines = text.split(/\r?\n/).filter(Boolean).slice(-maxLines).map((l) => truncate(l, 500));
    return { path: HOST_LOG, exists: true, lines };
  } catch (e) {
    return { path: HOST_LOG, exists: false, error: String(e && e.message ? e.message : e), lines: [] };
  }
}

/**
 * 记录 host.log 当前字节位置，后续用 readHostLogSince 只读取本轮新增日志。
 * 文件不存在或读取失败时返回 exists=false / size=0。
 */
function captureLogMarker() {
  const at = new Date().toISOString();
  try {
    if (!fs.existsSync(HOST_LOG)) return { exists: false, size: 0, at };
    return { exists: true, size: fs.statSync(HOST_LOG).size, at };
  } catch (e) {
    return { exists: false, size: 0, at, error: String((e && e.message) || e) };
  }
}

/**
 * 读取 host.log 在 marker 之后新增的内容。
 * 日志为 UTF-8 无 BOM 追加写；若文件体积变小（>512KB 截断重写）或 marker 前不存在则读取全文并标记 truncated。
 * 按字节偏移读取，跳过可能被截断的首行；最多返回末尾 maxLines 行。
 */
function readHostLogSince(marker, opts = {}) {
  const maxLines = opts.maxLines || 2000;
  try {
    if (!fs.existsSync(HOST_LOG)) {
      return { path: HOST_LOG, exists: false, truncated: false, size: 0, lineCount: 0, lines: [] };
    }
    const buf = fs.readFileSync(HOST_LOG);
    const size = buf.length;
    const startSize = marker && typeof marker.size === 'number' ? marker.size : 0;
    const markerMissing = !marker || marker.exists === false;
    let offset = startSize;
    let truncated = false;
    if (markerMissing) {
      offset = 0;
    } else if (startSize > size) {
      // 文件被截断重写（Log.Init 或运行期 >512KB）：读取当前全文
      offset = 0;
      truncated = true;
    }
    let slice = buf.subarray(Math.min(offset, size));
    // 偏移落在行中间时丢弃不完整首行（正常情况下 host.log 总以换行结尾，不会触发）
    if (offset > 0 && offset < size && buf[offset - 1] !== 0x0a) {
      const nl = slice.indexOf(0x0a);
      slice = nl >= 0 ? slice.subarray(nl + 1) : Buffer.alloc(0);
    }
    const text = slice.toString('utf8').replace(/^\uFEFF/, '');
    const allLines = text.split(/\r?\n/).filter(Boolean);
    const lines = allLines.slice(-maxLines).map((l) => truncate(l, 500));
    return {
      path: HOST_LOG,
      exists: true,
      startOffset: offset,
      size,
      truncated,
      lineCount: lines.length,
      totalNewLines: allLines.length,
      lines,
    };
  } catch (e) {
    return {
      path: HOST_LOG,
      exists: false,
      error: String((e && e.message) || e),
      truncated: false,
      size: 0,
      lineCount: 0,
      lines: [],
    };
  }
}

// ---------------------------------------------------------------------------
// 参数 / 启动 / 清理
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  let exe = null;
  let port = DEFAULT_PORT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--exe' && argv[i + 1]) exe = path.resolve(argv[++i]);
    else if (argv[i] === '--port' && argv[i + 1]) {
      port = parseInt(argv[++i], 10);
      if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('无效 --port');
    }
  }
  return { exe: exe || DEFAULT_EXE, port };
}

function buildHostEnv(port, baseEnv = process.env) {
  const flag = `--remote-debugging-port=${port}`;
  const prev = baseEnv.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
  // 更新隔离：默认彻底禁用 UpdateManager（不联网/不调度/不读写设置）；外部显式设置（含置空串）时优先采用，
  // 便于开发时用 MIJING_TEST_NO_UPDATE='' + MIJING_UPDATE_API 联调本地 mock。
  const noUpdate =
    typeof baseEnv.MIJING_TEST_NO_UPDATE === 'string' ? baseEnv.MIJING_TEST_NO_UPDATE : '1';
  return {
    ...baseEnv,
    // 测试期隔离：宿主不真实替换系统光标（taskkill /F 不会触发 ProcessExit，避免光标残留）
    MIJING_TEST_NO_SYSTEM_CURSOR: '1',
    MIJING_TEST_NO_UPDATE: noUpdate,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: prev ? `${flag} ${prev}` : flag,
  };
}

// 兜底恢复系统光标（不受 MIJING_TEST_NO_SYSTEM_CURSOR 影响，始终真实调用 SPI_SETCURSORS）
// 仅传入原生宿主 exe（旧 Electron 产物不认识 --restore-cursors，调用方需传 restoreCursors:false）。
function restoreSystemCursors(exe) {
  if (!exe) return { ok: false, exit: null, durationMs: 0, error: 'exe missing' };
  const t0 = nowMs();
  try {
    execFileSync(exe, ['--restore-cursors'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 15000,
    });
    return { ok: true, exit: 0, durationMs: nowMs() - t0 };
  } catch (e) {
    const exit = e && typeof e.status === 'number' ? e.status : -1;
    return {
      ok: false,
      exit,
      durationMs: nowMs() - t0,
      error: e && e.code === 'ETIMEDOUT' ? 'timeout' : String((e && e.message) || e),
    };
  }
}

function launchHost({ exe, port }) {
  if (!fs.existsSync(exe)) throw new Error(`exe 不存在: ${exe}`);
  const child = spawn(exe, [], {
    cwd: path.dirname(exe),
    env: buildHostEnv(port),
    stdio: 'ignore',
    windowsHide: false,
  });
  child.spawnError = null;
  child.on('error', (e) => {
    child.spawnError = e;
  });
  return child;
}

function killTree(pid) {
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 15000,
    });
    return 0;
  } catch (e) {
    return e && typeof e.status === 'number' ? e.status : -1;
  }
}

function waitForChildExit(child, timeoutMs) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/**
 * 仅结束本次启动的进程树（taskkill /PID <pid> /T /F），等待宿主退出，
 * 并轮询确认无「秘境星仪」宿主残留与本次 UDF 关联的 msedgewebview2 残留。
 */
async function terminateHost(child, opts = {}) {
  const pid = child && child.pid ? child.pid : null;
  const exe = child && child.spawnargs && child.spawnargs[0] ? child.spawnargs[0] : null;
  let taskkillExit = null;
  if (pid) taskkillExit = killTree(pid);
  const childExited = await waitForChildExit(child, 5000);
  // taskkill /F 无法运行宿主退出钩子：结束进程树后主动兜底恢复系统光标
  // 仅在原生宿主上执行（旧 Electron 产物不支持 --restore-cursors，由 perf 传 restoreCursors:false 跳过）
  const cursorRestore =
    opts.restoreCursors === false ? { skipped: true, ok: true, exit: null, durationMs: 0 } : restoreSystemCursors(exe);

  const deadline = Date.now() + 12000;
  let last = { hosts: [], webviews: [] };
  for (;;) {
    last = getResiduals();
    if (last.hosts.length === 0 && last.webviews.length === 0) break;
    if (Date.now() >= deadline) break;
    await sleep(400);
  }
  return {
    pid,
    taskkillExit,
    childExited,
    hostResidual: last.hosts,
    webviewResidual: last.webviews.map((w) => ({
      pid: w.pid,
      ppid: w.ppid,
      commandLine: truncate(w.commandLine, 300),
    })),
    cursorRestore,
    ok: childExited && last.hosts.length === 0 && last.webviews.length === 0,
  };
}

// ---------------------------------------------------------------------------
// CDP
// ---------------------------------------------------------------------------
async function waitForTarget(port, timeoutMs = 30000, opts = {}) {
  const pollMs = opts.pollMs || 200;
  const urlPrefix = opts.urlPrefix || APP_URL_PREFIX;
  const child = opts.child || null;
  const deadline = Date.now() + timeoutMs;
  let lastErr;

  while (Date.now() < deadline) {
    if (child) {
      if (child.spawnError) throw new Error('启动宿主失败: ' + child.spawnError.message);
      if (child.exitCode !== null) {
        throw new Error(`宿主进程提前退出 (exitCode=${child.exitCode})，可能已有同名实例在运行`);
      }
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find(
        (t) => t.type === 'page' && typeof t.url === 'string' && t.url.startsWith(urlPrefix) && t.webSocketDebuggerUrl
      );
      if (page) return page;
      lastErr = new Error(
        'page target not ready: ' + JSON.stringify(list.map((t) => [t.type, t.url]))
      );
    } catch (e) {
      lastErr = e;
    }
    await sleep(pollMs);
  }
  throw new Error('等待 CDP target 超时: ' + (lastErr && lastErr.message));
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = new Map();
    let seq = 0;
    let closed = false;

    ws.addEventListener('open', () => {
      resolve({
        ws,
        send,
        on,
        close() {
          if (closed) return;
          closed = true;
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        },
      });
    });
    ws.addEventListener('error', () => reject(new Error('WebSocket error')));
    ws.addEventListener('close', () => {
      for (const { reject: rej } of pending.values()) rej(new Error('WebSocket closed'));
      pending.clear();
    });
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      } else if (msg.method) {
        const set = listeners.get(msg.method);
        if (set) {
          for (const fn of set) {
            try {
              fn(msg.params || {});
            } catch {
              /* ignore listener errors */
            }
          }
        }
      }
    });

    function send(method, params = {}) {
      return new Promise((res, rej) => {
        if (closed) return rej(new Error('WebSocket closed'));
        const id = ++seq;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    function on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method).delete(fn);
    }
  });
}

// ---------------------------------------------------------------------------
// 页面检查表达式
// ---------------------------------------------------------------------------
const PAGE_STATE_EXPR = `(() => {
  try {
    const c = document.querySelector('#canvas-container canvas') || document.querySelector('canvas');
    let glVersion = null, glRenderer = null, glError = null;
    try {
      const g = c && (c.getContext('webgl2') || c.getContext('webgl'));
      if (g) {
        glVersion = g.getParameter(g.VERSION);
        glRenderer = g.getParameter(g.RENDERER);
        if (g.isContextLost && g.isContextLost()) glError = 'context lost';
      }
    } catch (e) { glError = String(e && e.message || e); }
    const panel = document.getElementById('control-panel');
    const wrapper = panel ? panel.parentElement : null;
    const fxCanvasEl = document.getElementById('mj-fx-canvas');
    const resources = performance.getEntriesByType('resource').map((r) => r.name);
    return JSON.stringify({
      ready: !!(c && c.width > 0 && c.height > 0 && glVersion && panel),
      href: location.href,
      origin: location.origin,
      title: document.title,
      canvasCount: document.querySelectorAll('canvas').length,
      canvasSize: c ? [c.width, c.height] : null,
      canvasClientSize: c ? [c.clientWidth, c.clientHeight] : null,
      viewport: [window.innerWidth, window.innerHeight],
      devicePixelRatio: window.devicePixelRatio,
      screen: [screen.width, screen.height],
      glVersion,
      glRenderer,
      glError,
      panelPresent: !!panel,
      panelText: panel ? panel.innerText.replace(/\\s+/g, ' ').slice(0, 80) : null,
      panelHasText: !!(panel && panel.innerText.includes('控制台')),
      preload: {
        envObject: typeof window.__XG_ENV__ === 'object' && window.__XG_ENV__ !== null,
        style: !!document.getElementById('xg-console-style'),
        wrapperClass: !!(wrapper && wrapper.classList.contains('xg-console')),
      },
      fx: {
        api: !!(window.__MJ_FX__ && typeof window.__MJ_FX__.onCursor === 'function'
          && typeof window.__MJ_FX__.triggerExitShatter === 'function'),
        canvas: !!fxCanvasEl,
        canvasPointerEvents: fxCanvasEl ? getComputedStyle(fxCanvasEl).pointerEvents : null,
        cursor: (() => {
          try {
            const root = document.documentElement;
            const rs = getComputedStyle(root);
            return {
              varValue: (rs.getPropertyValue('--mj-cursor') || '').trim(),
              varPointer: (rs.getPropertyValue('--mj-cursor-pointer') || '').trim(),
              htmlHasCustomClass: root.classList.contains('mj-custom-cursor'),
              htmlCursor: rs.cursor,
              bodyCursor: document.body ? getComputedStyle(document.body).cursor : null,
              envHost: !!(window.__XG_ENV__ && window.__XG_ENV__ !== null),
            };
          } catch (e) {
            return { error: String(e && e.message || e) };
          }
        })(),
      },
      bodyBg: getComputedStyle(document.body).backgroundColor,
      visibility: document.visibilityState,
      resourceCount: resources.length,
      threeLoaded: resources.some((n) => n.includes('three.module.js')),
      errorText: null,
    });
  } catch (e) {
    return JSON.stringify({ ready: false, errorText: String(e && e.stack || e) });
  }
})()`;

// 各主题 accent/secondary 色值（与 app/fx.js THEME_PALETTES 保持一致）
const THEME_COLORS = {
  obsidianGold: { accent: 'ffba42', secondary: 'ffe299' },
  celestialSilver: { accent: '38e8ff', secondary: 'bae6fd' },
  arcaneEmerald: { accent: '22f2a6', secondary: 'a7f3d0' },
  voidAmethyst: { accent: 'd946ef', secondary: 'f0abfc' },
};

// 探测前读取当前光标 CSS 变量，用于主流程兜底恢复时识别初始主题
const READ_CURSOR_VARS_EXPR = `(() => {
  const cs = getComputedStyle(document.documentElement);
  return JSON.stringify({
    cursor: (cs.getPropertyValue('--mj-cursor') || '').trim(),
    pointer: (cs.getPropertyValue('--mj-cursor-pointer') || '').trim(),
  });
})()`;

// 主题切换探测：读取初始主题与光标变量 -> 切换到与初始不同的主题 -> 必须恢复初始主题。
// 主题按钮无激活态 DOM 标识，故由初始光标颜色识别初始主题 key，再据此选择目标主题与恢复目标。
// 恢复放在独立 try 中，任何一步失败都不会把主题留在被测切换态。
const CURSOR_THEME_PROBE_EXPR = `(() => {
  const THEME_COLORS = ${JSON.stringify(THEME_COLORS)};
  const TARGET_ORDER = ['celestialSilver', 'arcaneEmerald', 'voidAmethyst', 'obsidianGold'];
  const STYLE_VARS = ['--mj-accent', '--mj-accent-strong', '--mj-secondary', '--mj-glow',
    '--mj-glow-soft', '--mj-icon-glow', '--mj-border', '--mj-cursor', '--mj-cursor-pointer'];
  const out = {
    initial: null,
    initialThemeKey: null,
    targetTheme: null,
    switched: null,
    restored: null,
    restoredMatchesInitial: false,
    restoreMode: null,
    themeTouched: false,
    restoreAttempted: false,
    error: null,
  };
  const read = () => {
    const cs = getComputedStyle(document.documentElement);
    return {
      cursor: (cs.getPropertyValue('--mj-cursor') || '').trim(),
      pointer: (cs.getPropertyValue('--mj-cursor-pointer') || '').trim(),
    };
  };
  const decodeCursor = (value) => {
    if (typeof value !== 'string' || !value.trim()) return '';
    const trimmed = value.trim();
    const m = /^url\\(\\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\\s*\\)/i.exec(trimmed);
    let uri = m ? (m[1] || m[2] || m[3] || '') : trimmed;
    if (/^data:image\\/svg\\+xml;base64,/i.test(uri)) {
      try { uri = atob(uri.slice(uri.indexOf(',') + 1)); } catch (e) { /* 保留原值 */ }
    }
    let text = uri;
    try { text = decodeURIComponent(uri); } catch (e) { text = uri.replace(/%23/gi, '#'); }
    return text.toLowerCase();
  };
  const matchTheme = (key, cursorText, pointerText) => {
    const c = THEME_COLORS[key];
    return cursorText.includes(c.accent) && cursorText.includes(c.secondary)
      && pointerText.includes(c.accent) && pointerText.includes(c.secondary);
  };
  const root = document.documentElement;
  const fx = window.__MJ_FX__;
  let initialInlineStyle = null;
  try {
    if (!fx || typeof fx.setTheme !== 'function') {
      out.error = 'setTheme unavailable';
    } else {
      out.initial = read();
      const initC = decodeCursor(out.initial.cursor);
      const initP = decodeCursor(out.initial.pointer);
      out.initialThemeKey = Object.keys(THEME_COLORS).find((key) => matchTheme(key, initC, initP)) || null;
      const initialText = initC + '\\n' + initP;
      out.targetTheme = TARGET_ORDER.find((key) =>
        key !== out.initialThemeKey && !initialText.includes(THEME_COLORS[key].accent)
      ) || (out.initialThemeKey === 'celestialSilver' ? 'arcaneEmerald' : 'celestialSilver');
      // 初始主题无法识别时，兜底快照内联 CSS 变量以便原样恢复
      if (!out.initialThemeKey) {
        initialInlineStyle = {};
        STYLE_VARS.forEach((name) => { initialInlineStyle[name] = root.style.getPropertyValue(name); });
      }
      out.themeTouched = true;
      fx.setTheme(out.targetTheme);
      out.switched = read();
    }
  } catch (e) {
    out.error = String(e && e.message || e);
  }
  try {
    if (out.themeTouched && fx && typeof fx.setTheme === 'function') {
      out.restoreAttempted = true;
      if (out.initialThemeKey) {
        fx.setTheme(out.initialThemeKey);
        out.restoreMode = 'themeKey';
      } else if (initialInlineStyle) {
        STYLE_VARS.forEach((name) => {
          if (initialInlineStyle[name]) root.style.setProperty(name, initialInlineStyle[name]);
          else root.style.removeProperty(name);
        });
        out.restoreMode = 'inlineStyle';
      }
      out.restored = read();
      out.restoredMatchesInitial = !!(out.initial && out.restored
        && out.restored.cursor === out.initial.cursor
        && out.restored.pointer === out.initial.pointer);
    }
  } catch (e) {
    out.error = (out.error ? out.error + '; ' : '') + 'restore: ' + String(e && e.message || e);
  }
  return JSON.stringify(out);
})()`;

// 宿主模式光标探测：onCursor 进入交互区域不得给 html 加 mj-custom-cursor 类，
// 也不得把 body/html 计算 cursor 变为 none；结束后复位并等待准星淡出。
const CURSOR_HOST_PROBE_EXPR = `(async () => {
  const root = document.documentElement;
  const snap = () => ({
    hasCustomClass: root.classList.contains('mj-custom-cursor'),
    bodyCursor: document.body ? getComputedStyle(document.body).cursor : null,
    htmlCursor: getComputedStyle(root).cursor,
  });
  const out = {
    envHost: !!(window.__XG_ENV__ && window.__XG_ENV__ !== null),
    before: null,
    afterInteractive: null,
    afterWait: null,
    resetCalled: false,
    error: null,
  };
  const fx = window.__MJ_FX__;
  try {
    out.before = snap();
    if (!fx || typeof fx.onCursor !== 'function') {
      out.error = 'onCursor unavailable';
    } else {
      fx.onCursor(Math.round(innerWidth / 2), Math.round(innerHeight / 2), true, true);
      out.afterInteractive = snap();
    }
  } catch (e) {
    out.error = String(e && e.message || e);
  }
  try {
    if (fx && typeof fx.onCursor === 'function') {
      fx.onCursor(0, 0, false, false);
      out.resetCalled = true;
    }
  } catch (e) {
    out.error = (out.error ? out.error + '; ' : '') + 'reset: ' + String(e && e.message || e);
  }
  try {
    await new Promise((r) => setTimeout(r, 500));
    out.afterWait = snap();
  } catch (e) {
    out.error = (out.error ? out.error + '; ' : '') + 'wait: ' + String(e && e.message || e);
  }
  return JSON.stringify(out);
})()`;

// 黑曜鎏金视觉/交互/宿主状态快照：按钮、暗角、__MJ_CONFIG__、__MJ_FX__ API 与 pointer、__MJ_HOST__、
// html 类名、碎屏退出标志。只读，不修改页面状态。
const FEATURE_SNAPSHOT_EXPR = `(() => {
  try {
    const root = document.documentElement;
    const container = document.getElementById('desktop-toggles');
    const readBtn = (id) => {
      const el = document.getElementById(id);
      const cs = el ? getComputedStyle(el) : null;
      return {
        present: !!el,
        inToggles: !!(el && container && container.contains(el)),
        tag: el ? el.tagName : null,
        active: !!(el && el.classList.contains('active')),
        ariaPressed: el ? el.getAttribute('aria-pressed') : null,
        text: el ? (el.innerText || '').trim().slice(0, 40) : null,
        visible: !!(el && cs && cs.display !== 'none' && cs.visibility !== 'hidden'),
        disabled: el ? !!el.disabled : null,
      };
    };
    const vEl = document.getElementById('mj-vignette');
    const vCs = vEl ? getComputedStyle(vEl) : null;
    const rules = [];
    const walk = (list) => {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!r) continue;
        // 注意: Chromium 中 CSSStyleRule 也带空的 cssRules(CSS Nesting)，不能据此判为分组规则
        if (r.selectorText && typeof r.cssText === 'string') {
          rules.push({ selectorText: r.selectorText, cssText: r.cssText });
        }
        if (r.cssRules && r.cssRules.length) walk(r.cssRules);
      }
    };
    try {
      for (let i = 0; i < document.styleSheets.length; i++) {
        try { walk(document.styleSheets[i].cssRules); } catch (e) { /* 跨域样式表忽略 */ }
      }
    } catch (e) { /* 忽略 */ }
    const baseRule = rules.find((r) => {
      const sel = r.selectorText || '';
      return sel.split(',').some((s) => s.trim() === '#mj-vignette');
    }) || null;
    const exitRule = rules.find((r) => {
      const sel = r.selectorText || '';
      return /mj-exiting/.test(sel) && /#mj-vignette/.test(sel) && /opacity\\s*:\\s*0/i.test(r.cssText);
    }) || null;
    const vignette = {
      present: !!vEl,
      ariaHidden: vEl ? vEl.getAttribute('aria-hidden') : null,
      position: vCs ? vCs.position : null,
      pointerEvents: vCs ? vCs.pointerEvents : null,
      zIndex: vCs ? vCs.zIndex : null,
      opacity: vCs ? vCs.opacity : null,
      display: vCs ? vCs.display : null,
      visibility: vCs ? vCs.visibility : null,
      backgroundImage: vCs ? (vCs.backgroundImage || '').slice(0, 500) : null,
      hasRadial: !!(baseRule && /radial-gradient/i.test(baseRule.cssText)),
      ruleHasCenter55_48: !!(baseRule && /radial-gradient\\([^)]*at\\s+55%\\s+48%/i.test(baseRule.cssText)),
      ruleText: baseRule ? baseRule.cssText.slice(0, 400) : null,
      exitFadeRule: !!exitRule,
      exitFadeSelector: exitRule ? exitRule.selectorText : null,
      exitFadeText: exitRule ? exitRule.cssText.slice(0, 240) : null,
    };
    const rawCfg = window.__MJ_CONFIG__;
    const cfgType = typeof rawCfg;
    const cfg = (cfgType === 'object' && rawCfg !== null) ? {
      hasCenterXRatio: Object.prototype.hasOwnProperty.call(rawCfg, 'centerXRatio'),
      hasCenterYOffsetRatio: Object.prototype.hasOwnProperty.call(rawCfg, 'centerYOffsetRatio'),
      hasOuterScale: Object.prototype.hasOwnProperty.call(rawCfg, 'outerScale'),
      centerXRatio: typeof rawCfg.centerXRatio === 'number' ? rawCfg.centerXRatio : null,
      centerYOffsetRatio: typeof rawCfg.centerYOffsetRatio === 'number' ? rawCfg.centerYOffsetRatio : null,
      outerScale: typeof rawCfg.outerScale === 'number' ? rawCfg.outerScale : null,
      valueTypes: {
        centerXRatio: typeof rawCfg.centerXRatio,
        centerYOffsetRatio: typeof rawCfg.centerYOffsetRatio,
        outerScale: typeof rawCfg.outerScale,
      },
    } : null;
    const fx = window.__MJ_FX__;
    const p = fx && fx.pointer;
    const h = window.__MJ_HOST__;
    return JSON.stringify({
      hostMode: !!(window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function'),
      toggles: {
        containerPresent: !!container,
        btnPerf: readBtn('btn-perf'),
        btnCursor: readBtn('btn-cursor'),
      },
      vignette,
      config: { type: cfgType, isNull: rawCfg === null, value: cfg },
      fx: {
        present: !!fx,
        keys: fx ? Object.keys(fx).sort() : [],
        types: {
          onCursor: fx ? typeof fx.onCursor : 'undefined',
          onClick: fx ? typeof fx.onClick : 'undefined',
          setTheme: fx ? typeof fx.setTheme : 'undefined',
          triggerExitShatter: fx ? typeof fx.triggerExitShatter : 'undefined',
          showOnboarding: fx ? typeof fx.showOnboarding : 'undefined',
          hideOnboarding: fx ? typeof fx.hideOnboarding : 'undefined',
          pointer: p === null ? 'null' : typeof p,
        },
      },
      pointer: {
        present: !!(p && typeof p === 'object'),
        keys: p && typeof p === 'object' ? Object.keys(p).sort() : [],
        x: p && typeof p.x === 'number' ? p.x : null,
        y: p && typeof p.y === 'number' ? p.y : null,
        inside: p && typeof p.inside === 'boolean' ? p.inside : null,
        types: p ? { x: typeof p.x, y: typeof p.y, inside: typeof p.inside } : null,
      },
      host: {
        present: !!(h && typeof h === 'object'),
        keys: h && typeof h === 'object' ? Object.keys(h).sort() : [],
        cursorEnabled: h ? h.cursorEnabled : null,
        cursorEnabledType: h ? typeof h.cursorEnabled : 'undefined',
        fullscreenApp: h ? h.fullscreenApp : null,
        fullscreenAppType: h ? typeof h.fullscreenApp : 'undefined',
      },
      html: {
        fullscreenApp: root.classList.contains('mj-fullscreen-app'),
        powerOff: root.classList.contains('mj-power-off'),
        customCursor: root.classList.contains('mj-custom-cursor'),
        className: root.className,
      },
      bodyExiting: !!(document.body && document.body.classList.contains('mj-exiting')),
      exitShatterType: fx ? typeof fx.triggerExitShatter : 'undefined',
      rendered: typeof window.__mjRendered === 'number' ? window.__mjRendered : null,
      hidden: !!document.hidden,
      visibility: document.visibilityState,
      error: null,
    });
  } catch (e) {
    return JSON.stringify({ error: String(e && e.stack || e) });
  }
})()`;

// 指针归一化探测：onCursor(0.75w, 0.25h, true) 应得到 x≈0.5 / y≈-0.5 / inside=true；
// onCursor(0, 0, false) 应归零；mj-pointer 事件至少派发两次且最后一次为归零态。
const POINTER_PROBE_EXPR = `(() => {
  const out = {
    initial: null,
    afterInside: null,
    afterReset: null,
    events: [],
    error: null,
  };
  const fx = window.__MJ_FX__;
  const read = () => {
    const p = fx && fx.pointer;
    if (!p || typeof p !== 'object') return null;
    return {
      x: p.x,
      y: p.y,
      inside: p.inside,
      types: { x: typeof p.x, y: typeof p.y, inside: typeof p.inside },
    };
  };
  const onEvt = (e) => {
    const d = e && e.detail ? e.detail : {};
    out.events.push({ x: d.x, y: d.y, inside: d.inside });
  };
  try {
    out.initial = read();
    if (!fx || typeof fx.onCursor !== 'function') {
      out.error = 'onCursor unavailable';
      return JSON.stringify(out);
    }
    window.addEventListener('mj-pointer', onEvt);
    fx.onCursor(Math.round(innerWidth * 0.75), Math.round(innerHeight * 0.25), true, false);
    out.afterInside = read();
    fx.onCursor(0, 0, false, false);
    out.afterReset = read();
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    try { window.removeEventListener('mj-pointer', onEvt); } catch (e) { /* 忽略 */ }
    try {
      if (fx && typeof fx.onCursor === 'function') fx.onCursor(0, 0, false, false);
    } catch (e) { /* 忽略 */ }
  }
  return JSON.stringify(out);
})()`;

// 宿主模式 #btn-cursor 点击探测：点击后按钮/状态/宿主状态翻转并等待宿主 cursorSetting 回发，
// 再点一次恢复。已带 4s 超时保护与 finally 兜底恢复，失败不会把光标开关留在关闭态。
const CURSOR_TOGGLE_PROBE_EXPR = `(async () => {
  const out = {
    hostMode: false,
    initial: null,
    off: null,
    on: null,
    eventsOffCount: 0,
    eventsOnCount: 0,
    eventsOffAllFalse: false,
    eventsOnAllTrue: false,
    timeoutOff: false,
    timeoutOn: false,
    restored: false,
    error: null,
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const getBtn = () => document.getElementById('btn-cursor');
  const snap = () => {
    const b = getBtn();
    const h = window.__MJ_HOST__ || {};
    return {
      present: !!b,
      active: !!(b && b.classList.contains('active')),
      ariaPressed: b ? b.getAttribute('aria-pressed') : null,
      cursorEnabled: typeof h.cursorEnabled === 'boolean' ? h.cursorEnabled : null,
    };
  };
  const events = [];
  const onEvt = (e) => {
    const d = e && e.detail ? e.detail : {};
    events.push(!!d.enabled);
  };
  const waitFor = async (pred, timeoutMs) => {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
      if (pred()) return true;
      await sleep(30);
    }
    return pred();
  };
  try {
    out.hostMode = !!(window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function');
    out.initial = snap();
    if (!out.hostMode || !out.initial.present) {
      out.error = !out.hostMode ? 'host mode unavailable' : 'btn-cursor missing';
      return JSON.stringify(out);
    }
    if (out.initial.cursorEnabled !== true) {
      out.error = 'initial cursorEnabled not true';
      return JSON.stringify(out);
    }
    window.addEventListener('mj-cursor-setting', onEvt);
    getBtn().click();
    out.timeoutOff = !(await waitFor(() => {
      const s = snap();
      return s.cursorEnabled === false && s.active === false && s.ariaPressed === 'false'
        && events.filter((v) => v === false).length >= 2;
    }, 4000));
    out.off = snap();
    out.eventsOffCount = events.filter((v) => v === false).length;
    out.eventsOffAllFalse = out.eventsOffCount > 0 && events.every((v) => v === false);

    getBtn().click();
    out.timeoutOn = !(await waitFor(() => {
      const s = snap();
      return s.cursorEnabled === true && s.active === true && s.ariaPressed === 'true'
        && events.filter((v) => v === true).length >= 2;
    }, 4000));
    out.on = snap();
    out.eventsOnCount = events.filter((v) => v === true).length;
    out.eventsOnAllTrue = out.eventsOnCount > 0 && events.filter((v) => v === true).length === out.eventsOnCount;
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    try {
      window.removeEventListener('mj-cursor-setting', onEvt);
      let s = snap();
      if (s.cursorEnabled !== true || s.active !== true) {
        // 兜底恢复：当前为关则再点一次
        const b = getBtn();
        if (b) b.click();
        await waitFor(() => {
          const x = snap();
          return x.cursorEnabled === true && x.active === true && x.ariaPressed === 'true';
        }, 3000);
      }
      s = snap();
      out.restored = s.cursorEnabled === true && s.active === true && s.ariaPressed === 'true';
    } catch (e) {
      out.error = (out.error ? out.error + '; ' : '') + 'restore: ' + String(e && e.message || e);
    }
  }
  return JSON.stringify(out);
})()`;

// #btn-perf 低占用开关探测：点击切 html.mj-power-off 并移除按钮 active，再点一次完全恢复。
const PERF_TOGGLE_PROBE_EXPR = `(async () => {
  const out = {
    initial: null,
    afterOff: null,
    afterOn: null,
    timeoutOff: false,
    timeoutOn: false,
    error: null,
  };
  const root = document.documentElement;
  const getBtn = () => document.getElementById('btn-perf');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = () => {
    const b = getBtn();
    return {
      present: !!b,
      active: !!(b && b.classList.contains('active')),
      ariaPressed: b ? b.getAttribute('aria-pressed') : null,
      powerOffClass: root.classList.contains('mj-power-off'),
    };
  };
  const waitFor = async (pred, timeoutMs) => {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
      if (pred()) return true;
      await sleep(30);
    }
    return pred();
  };
  try {
    out.initial = snap();
    if (!out.initial.present) {
      out.error = 'btn-perf missing';
      return JSON.stringify(out);
    }
    getBtn().click();
    out.timeoutOff = !(await waitFor(() => {
      const s = snap();
      return s.powerOffClass === true && s.active === false && s.ariaPressed === 'false';
    }, 2000));
    out.afterOff = snap();
    if (out.initial.active) {
      getBtn().click();
      out.timeoutOn = !(await waitFor(() => {
        const s = snap();
        return s.powerOffClass === false && s.active === true && s.ariaPressed === 'true';
      }, 2000));
      out.afterOn = snap();
    } else {
      // 初始即关闭时只验证一次切换即可恢复
      out.afterOn = out.afterOff;
      out.timeoutOn = false;
    }
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    try {
      // 兜底恢复低占用开启（无 mj-power-off 且按钮 active）
      if (root.classList.contains('mj-power-off')) {
        const b = getBtn();
        if (b) b.click();
        await waitFor(() => {
          const s = snap();
          return s.powerOffClass === false && s.active === true && s.ariaPressed === 'true';
        }, 2000);
      }
    } catch (e) { /* 忽略 */ }
  }
  return JSON.stringify(out);
})()`;

// 全屏应用自动暂停探测：低占用开启时加 html.mj-fullscreen-app 应暂停主循环渲染（__mjRendered 不增长），
// 移除后恢复渲染。仅模拟页面 class，不发送宿主消息，结束后必定移除该类。
const FULLSCREEN_PAUSE_PROBE_EXPR = `(async () => {
  const out = {
    hiddenBefore: !!document.hidden,
    lowPowerOn: null,
    hostFullscreenBefore: null,
    classBefore: null,
    s0: null,
    s1: null,
    s2: null,
    suspendedDelta: null,
    resumedDelta: null,
    rafCount: 0,
    restored: false,
    error: null,
    // 诊断：探测窗口内 html class 变化与 mj-fullscreen-state 事件（宿主误发 fullscreenApp 时用于定位）
    dbgClassLog: [],
    dbgEvents: [],
  };
  const root = document.documentElement;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dbgT0 = Math.round(performance.now());
  let dbgLastCls = root.className;
  const dbgMo = typeof MutationObserver === 'function' ? new MutationObserver(() => {
    if (root.className !== dbgLastCls) {
      out.dbgClassLog.push({ t: Math.round(performance.now()) - dbgT0, cls: root.className });
      dbgLastCls = root.className;
    }
  }) : null;
  if (dbgMo) dbgMo.observe(root, { attributes: true, attributeFilter: ['class'] });
  const dbgOnFs = (e) => out.dbgEvents.push({ t: Math.round(performance.now()) - dbgT0, d: e && e.detail });
  window.addEventListener('mj-fullscreen-state', dbgOnFs);
  try {
    out.classBefore = root.classList.contains('mj-fullscreen-app');
    out.lowPowerOn = !root.classList.contains('mj-power-off');
    const h = window.__MJ_HOST__ || {};
    out.hostFullscreenBefore = h.fullscreenApp === true;
    if (out.hiddenBefore) {
      out.error = 'page hidden';
      return JSON.stringify(out);
    }
    if (!out.lowPowerOn) {
      out.error = 'low power mode off';
      return JSON.stringify(out);
    }
    if (out.classBefore || out.hostFullscreenBefore) {
      out.error = 'fullscreen already active';
      return JSON.stringify(out);
    }
    root.classList.add('mj-fullscreen-app');
    await sleep(300);
    out.s0 = typeof window.__mjRendered === 'number' ? window.__mjRendered : 0;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        out.rafCount++;
        if (performance.now() - t0 >= 1000) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    out.s1 = typeof window.__mjRendered === 'number' ? window.__mjRendered : 0;
    out.suspendedDelta = out.s1 - out.s0;
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    try {
      root.classList.remove('mj-fullscreen-app');
      await sleep(800);
      out.s2 = typeof window.__mjRendered === 'number' ? window.__mjRendered : 0;
      if (out.s1 !== null && out.s2 !== null) out.resumedDelta = out.s2 - out.s1;
      out.restored = !root.classList.contains('mj-fullscreen-app');
    } catch (e) {
      out.error = (out.error ? out.error + '; ' : '') + 'restore: ' + String(e && e.message || e);
    }
    try { if (dbgMo) dbgMo.disconnect(); window.removeEventListener('mj-fullscreen-state', dbgOnFs); } catch (e) { /* ignore */ }
  }
  return JSON.stringify(out);
})()`;

// 更新隔离探测：宿主以 MIJING_TEST_NO_UPDATE=1 启动时 #update-section 应完全不可见，
// __MJ_HOST__.update 为 disabled 快照；同时拉取静态 index.html 校验更新区初始带 hidden（浏览器独立预览需求）。
const UPDATE_ISOLATION_PROBE_EXPR = `(async () => {
  const out = {
    sectionPresent: false,
    hiddenClass: false,
    visible: false,
    offsetParentNull: null,
    display: null,
    visibility: null,
    hostUpdateFieldPresent: false,
    hostUpdateState: null,
    hostUpdateIsDisabled: false,
    hostKeys: [],
    htmlFetched: false,
    htmlSectionPresent: false,
    htmlSectionHidden: false,
    htmlSectionTag: null,
    fetchError: null,
    error: null,
  };
  try {
    const sec = document.getElementById('update-section');
    const cs = sec ? getComputedStyle(sec) : null;
    out.sectionPresent = !!sec;
    out.hiddenClass = !!(sec && sec.classList.contains('hidden'));
    out.offsetParentNull = sec ? sec.offsetParent === null : null;
    out.display = cs ? cs.display : null;
    out.visibility = cs ? cs.visibility : null;
    out.visible = !!(sec && cs
      && cs.display !== 'none'
      && cs.visibility !== 'hidden'
      && !sec.classList.contains('hidden')
      && sec.offsetParent !== null
      && sec.getClientRects().length > 0);
    const h = window.__MJ_HOST__ || {};
    out.hostKeys = Object.keys(h).sort();
    out.hostUpdateFieldPresent = Object.prototype.hasOwnProperty.call(h, 'update');
    const u = h.update;
    if (u && typeof u === 'object') {
      out.hostUpdateState = typeof u.state === 'string' ? u.state : null;
      out.hostUpdateIsDisabled = u.state === 'disabled';
    }
    try {
      const resp = await fetch(location.href, { cache: 'no-store' });
      const html = await resp.text();
      out.htmlFetched = resp.ok === true && typeof html === 'string' && html.length > 0;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const el = doc.getElementById('update-section');
      out.htmlSectionPresent = !!el;
      if (el) {
        out.htmlSectionTag = el.tagName;
        const inlineStyle = el.getAttribute('style') || '';
        out.htmlSectionHidden = el.classList.contains('hidden')
          || el.hasAttribute('hidden')
          || /display\\s*:\\s*none/i.test(inlineStyle);
      }
    } catch (e) {
      out.fetchError = String(e && e.message || e);
    }
  } catch (e) {
    out.error = String(e && e.message || e);
  }
  return JSON.stringify(out);
})()`;

// 更新 UI 合成事件探测（不依赖宿主）：依次派发 mj-update-status 驱动页面渲染并检查 DOM/布局，
// 结束后必定恢复 disabled 快照（隐藏更新区、面板高度复原），避免影响后续检查与页面状态。
const UPDATE_UI_PROBE_EXPR = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id);
  const isVisible = (el) => {
    if (!el) return false;
    if (el.classList.contains('hidden')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    return el.getClientRects().length > 0 && el.offsetParent !== null;
  };
  const txt = (el) => (el ? String(el.textContent || '').replace(/\\s+/g, ' ').trim() : null);
  const base = (over) => Object.assign({
    type: 'updateStatus',
    state: 'idle',
    currentVersion: '2.3.0',
    version: '',
    tag: '',
    notesUrl: '',
    asset: '',
    progress: 0,
    downloaded: 0,
    total: 0,
    error: '',
    errorCode: '',
    autoCheck: true,
    autoInstall: false,
    lastCheckUtc: '',
  }, over || {});
  const dispatch = (detail) => {
    try {
      window.dispatchEvent(new CustomEvent('mj-update-status', { detail }));
      return null;
    } catch (e) {
      return String(e && e.message || e);
    }
  };
  const snap = () => {
    const sec = $('update-section');
    const fill = $('update-progress-fill');
    const wrap = $('update-progress-wrap');
    const panel = $('control-panel');
    const toggle = $('btn-toggle-ui');
    let panelH = null;
    let panelW = null;
    let maxH = null;
    let hit = null;
    let hitInfo = null;
    if (panel) {
      panelH = panel.offsetHeight;
      panelW = panel.offsetWidth;
      const pcs = getComputedStyle(panel);
      maxH = pcs.maxHeight && pcs.maxHeight !== 'none' ? parseFloat(pcs.maxHeight) : null;
    }
    if (toggle) {
      const r = toggle.getBoundingClientRect();
      let el = null;
      if (r.width > 0 && r.height > 0) {
        el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      }
      hit = !!(el && (el === toggle || toggle.contains(el) || el.contains(toggle)));
      hitInfo = {
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        hitTag: el ? el.tagName : null,
        hitId: el ? el.id : null,
      };
    }
    return {
      sectionPresent: !!sec,
      sectionHasHiddenClass: !!(sec && sec.classList.contains('hidden')),
      sectionVisible: isVisible(sec),
      compactVisible: isVisible($('update-compact')),
      bannerVisible: isVisible($('update-banner')),
      titleText: txt($('update-title')),
      subText: txt($('update-sub')),
      versionText: txt($('update-version')),
      compactText: txt($('update-compact-text')),
      checkBtnVisible: isVisible($('btn-update-check')),
      checkBtnText: txt($('btn-update-check')),
      checkBtnDisabled: $('btn-update-check') ? !!$('btn-update-check').disabled : null,
      primaryVisible: isVisible($('btn-update-primary')),
      primaryText: txt($('btn-update-primary')),
      primaryDisabled: $('btn-update-primary') ? !!$('btn-update-primary').disabled : null,
      notesVisible: isVisible($('btn-update-notes')),
      progressVisible: isVisible(wrap),
      progressWidth: fill ? String(fill.style.width || '') : null,
      panelHeight: panelH,
      panelWidth: panelW,
      panelMaxHeightPx: maxH,
      toggleHit: hit,
      toggleHitInfo: hitInfo,
    };
  };
  const out = { steps: {}, wins: [], dispatchErrors: [], restored: false, consoleWasHidden: false, error: null };
  // 控制台空闲 4s 后由 preload 自动加 xg-console-hidden（wrapper 上 opacity 0 / visibility hidden /
  // pointer-events none，visibility 继承导致更新区和按钮命中全部失效）。探针开始时若处于隐藏态，
  // 临时移除该 class 后再快照，finally 中恢复原状，避免干扰后续检查与真实显示状态。
  const panelEl = $('control-panel');
  const consoleWrap = panelEl ? panelEl.parentElement : null;
  if (consoleWrap && consoleWrap.classList.contains('xg-console-hidden')) {
    out.consoleWasHidden = true;
    consoleWrap.classList.remove('xg-console-hidden');
    await sleep(80);
  }
  const onError = (ev) => out.wins.push(String(ev && (ev.message || ev.error) || ev));
  const onRej = (ev) => out.wins.push('unhandledrejection: ' + String(ev && (ev.reason && (ev.reason.message || ev.reason) || ev)));
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRej);
  const note = {
    notesUrl: 'https://github.com/ZTxxxx42/mijing-xingyi/releases/tag/v9.9.9',
    asset: 'MijingXingyi-9.9.9-x64.msi',
    version: '9.9.9',
    tag: 'v9.9.9',
  };
  // 同步派发并立即快照（renderUpdateStatus 为同步执行），避免与宿主随后推送的真实
  // disabled 状态交错导致偶发隐藏（宿主推送是异步的）。
  const apply = (over) => {
    out.dispatchErrors.push(dispatch(base(over)));
    return snap();
  };
  try {
    out.steps.disabledBefore = snap();
    out.steps.available = apply(Object.assign({}, note, {
      state: 'available', progress: 0, downloaded: 0, total: 12288,
    }));
    out.steps.downloading = apply(Object.assign({}, note, {
      state: 'downloading', progress: 42, downloaded: 5161, total: 12288,
    }));
    out.steps.ready = apply(Object.assign({}, note, {
      state: 'ready', progress: 100, downloaded: 12288, total: 12288,
    }));
    out.steps.error = apply(Object.assign({}, note, {
      state: 'error', progress: 0, downloaded: 0, total: 12288,
      error: '安装包校验失败，已取消更新', errorCode: 'sha_mismatch',
    }));
    out.steps.disabledAfter = apply({ state: 'disabled', autoCheck: false });
    out.restored = out.steps.disabledAfter.sectionVisible === false;
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRej);
    try {
      // 兜底恢复 disabled 快照，避免影响后续检查
      if ($('update-section') && !$('update-section').classList.contains('hidden')) {
        dispatch(base({ state: 'disabled', autoCheck: false }));
        await sleep(150);
      }
      if (out.consoleWasHidden && consoleWrap) consoleWrap.classList.add('xg-console-hidden');
    } catch (e) { /* 忽略恢复失败 */ }
  }
  return JSON.stringify(out);
})()`;

/**
 * 提取 url(...) 中的 SVG 数据 URI 并解码为小写文本，兼容 URL 编码（%23ffba42）、
 * 原始十六进制（#ffba42）与 base64 data URI。
 */
function cursorDataText(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  const m = /^url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/i.exec(trimmed);
  let uri = m ? (m[1] || m[2] || m[3] || '') : trimmed;
  if (/^data:image\/svg\+xml;base64,/i.test(uri)) {
    try {
      uri = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64').toString('utf8');
    } catch {
      /* 保留原始值再尝试 URI 解码 */
    }
  }
  let text = uri;
  try {
    text = decodeURIComponent(uri);
  } catch {
    text = uri.replace(/%23/gi, '#');
  }
  return text.toLowerCase();
}

function isSvgCursorVar(value) {
  return cursorDataText(value).includes('data:image/svg+xml');
}

// 由光标变量解码内容识别当前主题 key（需同时匹配该主题 accent 与 secondary）
function identifyThemeKey(cursorValue, pointerValue) {
  const cText = cursorDataText(cursorValue);
  const pText = cursorDataText(pointerValue);
  if (!cText.includes('data:image/svg+xml') || !pText.includes('data:image/svg+xml')) return null;
  return Object.keys(THEME_COLORS).find((key) => {
    const t = THEME_COLORS[key];
    return cText.includes(t.accent) && cText.includes(t.secondary)
      && pText.includes(t.accent) && pText.includes(t.secondary);
  }) || null;
}

async function evalPage(cdp, expression, opts = {}) {
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: opts.awaitPromise !== false,
  });
  if (r.exceptionDetails) {
    throw new Error('Runtime.evaluate 异常: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
  }
  return r.result ? r.result.value : undefined;
}

async function readPageState(cdp) {
  const raw = await evalPage(cdp, PAGE_STATE_EXPR);
  return JSON.parse(raw);
}

function evaluateChecks(pageState, errors, favicon, screenshot) {
  const vs = pageState.viewport || [0, 0];
  const dpr = pageState.devicePixelRatio || 1;
  const ratio = Math.min(dpr, 2);
  const expectedW = Math.floor(vs[0] * ratio);
  const expectedH = Math.floor(vs[1] * ratio);
  const cs = pageState.canvasSize;
  const canvasPresent = pageState.canvasCount > 0 && Array.isArray(cs);
  const sizeOk =
    canvasPresent &&
    cs[0] > 0 &&
    cs[1] > 0 &&
    Math.abs(cs[0] - expectedW) <= 2 &&
    Math.abs(cs[1] - expectedH) <= 2;

  const favNet = favicon.network || [];
  const faviconOk =
    !!favicon.fetch &&
    favicon.fetch.status === 200 &&
    favicon.fetch.bytes > 0 &&
    favNet.every((r) => r.status === 200) &&
    !errors.badResponses.some((r) => /favicon/i.test(r.url));

  const preload = pageState.preload || {};
  const fx = pageState.fx || {};
  const cursorState = fx.cursor || {};
  const cursorProbe = pageState.cursorProbe || {};

  const themeProbe = cursorProbe.theme || null;
  const themeProbeOk = (() => {
    if (!themeProbe || themeProbe.error) return false;
    if (themeProbe.restoreAttempted !== true) return false;
    const init = themeProbe.initial || {};
    const switched = themeProbe.switched || themeProbe.silver || {};
    const restored = themeProbe.restored || {};
    const initC = init.cursor;
    const initP = init.pointer;
    const switchedC = switched.cursor;
    const switchedP = switched.pointer;
    const restC = restored.cursor;
    const restP = restored.pointer;
    if (!initC || !initP || !switchedC || !switchedP || !restC || !restP) return false;
    if (!isSvgCursorVar(initC) || !isSvgCursorVar(initP)) return false;
    if (!isSvgCursorVar(switchedC) || !isSvgCursorVar(switchedP)) return false;
    if (!isSvgCursorVar(restC) || !isSvgCursorVar(restP)) return false;
    // 由初始变量识别初始主题（必须命中当前已知主题之一，且与探测记录一致）
    const initialKey = identifyThemeKey(initC, initP);
    if (!initialKey) return false;
    if (themeProbe.initialThemeKey !== initialKey) return false;
    // 目标主题必须存在且与初始主题不同
    const targetKey = themeProbe.targetTheme;
    if (!targetKey || targetKey === initialKey || !THEME_COLORS[targetKey]) return false;
    if (switchedC === initC || switchedP === initP) return false;
    // 切换后两个变量均随目标主题变色：解码含目标 accent 与 secondary，且不再含初始 accent
    const target = THEME_COLORS[targetKey];
    const initial = THEME_COLORS[initialKey];
    const switchedTextC = cursorDataText(switchedC);
    const switchedTextP = cursorDataText(switchedP);
    if (!switchedTextC.includes(target.accent) || !switchedTextC.includes(target.secondary)) return false;
    if (!switchedTextP.includes(target.accent) || !switchedTextP.includes(target.secondary)) return false;
    if (switchedTextC.includes(initial.accent) || switchedTextP.includes(initial.accent)) return false;
    // 恢复校验：显式布尔 + 与初始快照逐字符串相等
    if (themeProbe.restoredMatchesInitial !== true) return false;
    if (restC !== initC || restP !== initP) return false;
    // 初始为 obsidianGold 时，初始/恢复值仍需含黑曜鎏金 ffba42
    if (initialKey === 'obsidianGold'
      && (!cursorDataText(initC).includes('ffba42') || !cursorDataText(initP).includes('ffba42')
        || !cursorDataText(restC).includes('ffba42') || !cursorDataText(restP).includes('ffba42'))) return false;
    return true;
  })();
  const fxCursorThemeOk =
    isSvgCursorVar(cursorState.varValue) && isSvgCursorVar(cursorState.varPointer) && themeProbeOk;

  const hostProbe = cursorProbe.host || null;
  const fxCursorHostNoHideOk = (() => {
    if (!hostProbe || hostProbe.error) return false;
    if (hostProbe.envHost !== true || hostProbe.resetCalled !== true) return false;
    const noHide = (s) =>
      !!s &&
      s.hasCustomClass === false &&
      typeof s.bodyCursor === 'string' &&
      s.bodyCursor.trim().toLowerCase() !== 'none' &&
      typeof s.htmlCursor === 'string' &&
      s.htmlCursor.trim().toLowerCase() !== 'none';
    return noHide(hostProbe.before) && noHide(hostProbe.afterInteractive) && noHide(hostProbe.afterWait);
  })();

  // ---- 黑曜鎏金视觉 / 交互 / 宿主状态桥（featureProbes 由主流程探测写入）----
  const probes = pageState.featureProbes || {};
  const init = probes.initial && !probes.initial.error ? probes.initial : null;
  const fin = probes.finalSnapshot && !probes.finalSnapshot.error ? probes.finalSnapshot : null;
  const pProbe = probes.pointer || null;
  const cProbe = probes.cursorToggle || null;
  const perfProbe = probes.perfToggle || null;
  const fsProbe = probes.fullscreenPause || null;
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const approx = (a, b, eps) => isNum(a) && Math.abs(a - b) <= eps;

  const btnCursorInit = init && init.toggles ? init.toggles.btnCursor : null;
  const btnPerfInit = init && init.toggles ? init.toggles.btnPerf : null;
  const btnCursorFin = fin && fin.toggles ? fin.toggles.btnCursor : null;
  const btnPerfFin = fin && fin.toggles ? fin.toggles.btnPerf : null;
  const togglesPresentOk = !!(
    init &&
    init.toggles &&
    init.toggles.containerPresent === true &&
    btnCursorInit && btnCursorInit.present === true && btnCursorInit.inToggles === true &&
    btnPerfInit && btnPerfInit.present === true && btnPerfInit.inToggles === true
  );
  const togglesInitialStateOk = !!(
    btnCursorInit && btnPerfInit &&
    btnCursorInit.active === true && btnCursorInit.ariaPressed === 'true' &&
    btnPerfInit.active === true && btnPerfInit.ariaPressed === 'true' &&
    init.host && init.host.cursorEnabled === true
  );

  const vig = init && init.vignette ? init.vignette : null;
  const vigOpacity = vig ? parseFloat(vig.opacity) : NaN;
  const vignetteOk = !!(
    vig &&
    vig.present === true &&
    vig.position === 'fixed' &&
    vig.pointerEvents === 'none' &&
    isFinite(vigOpacity) && vigOpacity > 0 &&
    vig.display !== 'none' &&
    vig.visibility !== 'hidden' &&
    vig.hasRadial === true &&
    vig.ruleHasCenter55_48 === true &&
    vig.exitFadeRule === true &&
    fin && fin.vignette && fin.vignette.present === true && fin.vignette.exitFadeRule === true
  );

  const cfgInfo = init && init.config ? init.config : { type: 'undefined', isNull: false, value: null };
  const cfgVal = cfgInfo.value;
  const cfgUndefined = cfgInfo.type === 'undefined' || (cfgInfo.type === 'object' && cfgInfo.isNull === true);
  const cfgValidShape = cfgUndefined || (cfgInfo.type === 'object' && cfgVal !== null && typeof cfgVal === 'object');
  const inRangeOrAbsent = (v, lo, hi) => v === null || (isNum(v) && v >= lo && v <= hi);
  const cfgFieldTypesOk = !cfgVal || (
    (!cfgVal.hasCenterXRatio || (cfgVal.valueTypes.centerXRatio === 'number' && isNum(cfgVal.centerXRatio))) &&
    (!cfgVal.hasCenterYOffsetRatio || (cfgVal.valueTypes.centerYOffsetRatio === 'number' && isNum(cfgVal.centerYOffsetRatio))) &&
    (!cfgVal.hasOuterScale || (cfgVal.valueTypes.outerScale === 'number' && isNum(cfgVal.outerScale)))
  );
  const cfgRangesOk = !cfgVal || (
    inRangeOrAbsent(cfgVal.centerXRatio, 0.54, 0.56) &&
    inRangeOrAbsent(cfgVal.centerYOffsetRatio, -0.06, 0.08) &&
    inRangeOrAbsent(cfgVal.outerScale, 0.92, 0.95)
  );
  const cfgHasCenterOverride = !!(cfgVal && (cfgVal.hasCenterXRatio || cfgVal.hasCenterYOffsetRatio));
  // 默认无 __MJ_CONFIG__ 时，暗角规则 at 55% 48% 间接验证 MJ_LAYOUT 默认 centerXRatio=0.55 / centerYOffsetRatio=0.02；
  // 若测试通过 __MJ_CONFIG__ 覆写中心参数，则只校验覆写值范围（暗角 CSS 为静态默认值）。
  const layoutConfigOk = !!(
    cfgValidShape && cfgFieldTypesOk && cfgRangesOk &&
    vig && vig.hasRadial === true &&
    (cfgHasCenterOverride ? true : vig.ruleHasCenter55_48 === true)
  );

  const fxInit = init && init.fx ? init.fx : null;
  const requiredFxFns = ['onCursor', 'onClick', 'setTheme', 'triggerExitShatter', 'showOnboarding', 'hideOnboarding'];
  const fxApiNamesOk = !!(
    fxInit && fxInit.present === true && fxInit.types &&
    requiredFxFns.every((k) => fxInit.types[k] === 'function') &&
    fxInit.types.pointer === 'object'
  );

  const vecTypesOk = (v) => !!(
    v && v.types && v.types.x === 'number' && v.types.y === 'number' && v.types.inside === 'boolean' &&
    isNum(v.x) && isNum(v.y) && typeof v.inside === 'boolean'
  );
  const pInit = init && init.pointer ? init.pointer : null;
  const pInside = pProbe ? pProbe.afterInside : null;
  const pReset = pProbe ? pProbe.afterReset : null;
  const pEvents = pProbe && Array.isArray(pProbe.events) ? pProbe.events : [];
  const lastP = pEvents[pEvents.length - 1] || null;
  const fxPointerOk = !!(
    pInit && pInit.present === true && vecTypesOk(pInit) &&
    pProbe && !pProbe.error &&
    vecTypesOk(pInside) && pInside.inside === true &&
    approx(pInside.x, 0.5, 0.02) && approx(pInside.y, -0.5, 0.02) &&
    vecTypesOk(pReset) && pReset.inside === false && pReset.x === 0 && pReset.y === 0 &&
    pEvents.length >= 2 &&
    lastP && lastP.inside === false && lastP.x === 0 && lastP.y === 0
  );

  const hostInit = init && init.host ? init.host : null;
  const htmlInit = init && init.html ? init.html : null;
  const hostFin = fin && fin.host ? fin.host : null;
  const htmlFin = fin && fin.html ? fin.html : null;
  const hostBridgeOk = !!(
    init && init.hostMode === true &&
    hostInit && hostInit.present === true &&
    hostInit.cursorEnabledType === 'boolean' && hostInit.fullscreenAppType === 'boolean' &&
    hostInit.cursorEnabled === true && hostInit.fullscreenApp === false &&
    htmlInit && htmlInit.fullscreenApp === false && htmlInit.fullscreenApp === hostInit.fullscreenApp &&
    hostFin && htmlFin && hostFin.fullscreenAppType === 'boolean' && hostFin.fullscreenApp === false &&
    htmlFin.fullscreenApp === hostFin.fullscreenApp &&
    init.bodyExiting === false
  );

  const cursorToggleHostOk = !!(
    cProbe && !cProbe.error && cProbe.hostMode === true &&
    cProbe.initial && cProbe.initial.present === true && cProbe.initial.active === true &&
    cProbe.initial.ariaPressed === 'true' && cProbe.initial.cursorEnabled === true &&
    cProbe.timeoutOff === false && cProbe.timeoutOn === false &&
    cProbe.off && cProbe.off.cursorEnabled === false && cProbe.off.active === false && cProbe.off.ariaPressed === 'false' &&
    cProbe.on && cProbe.on.cursorEnabled === true && cProbe.on.active === true && cProbe.on.ariaPressed === 'true' &&
    cProbe.eventsOffCount >= 2 && cProbe.eventsOffAllFalse === true &&
    cProbe.eventsOnCount >= 2 && cProbe.eventsOnAllTrue === true &&
    cProbe.restored === true &&
    btnCursorFin && btnCursorFin.active === true && btnCursorFin.ariaPressed === 'true' &&
    fin && fin.host && fin.host.cursorEnabled === true
  );

  const perfToggleOk = !!(
    perfProbe && !perfProbe.error &&
    perfProbe.initial && perfProbe.initial.present === true && perfProbe.initial.active === true &&
    perfProbe.initial.ariaPressed === 'true' && perfProbe.initial.powerOffClass === false &&
    perfProbe.timeoutOff === false && perfProbe.timeoutOn === false &&
    perfProbe.afterOff && perfProbe.afterOff.powerOffClass === true &&
    perfProbe.afterOff.active === false && perfProbe.afterOff.ariaPressed === 'false' &&
    perfProbe.afterOn && perfProbe.afterOn.powerOffClass === false &&
    perfProbe.afterOn.active === true && perfProbe.afterOn.ariaPressed === 'true' &&
    btnPerfFin && btnPerfFin.active === true && btnPerfFin.ariaPressed === 'true' &&
    fin && fin.html && fin.html.powerOff === false
  );

  const fullscreenPauseOk = !!(
    fsProbe && !fsProbe.error &&
    fsProbe.hiddenBefore === false && fsProbe.lowPowerOn === true &&
    fsProbe.classBefore === false && fsProbe.hostFullscreenBefore === false &&
    fsProbe.suspendedDelta === 0 && fsProbe.rafCount >= 5 &&
    isNum(fsProbe.resumedDelta) && fsProbe.resumedDelta >= 3 &&
    fsProbe.restored === true &&
    fin && fin.html && fin.html.fullscreenApp === false &&
    fin.host && fin.host.fullscreenApp === false &&
    fin.bodyExiting === false
  );

  const exitShatterGuardOk = !!(
    init && init.exitShatterType === 'function' && init.bodyExiting === false &&
    fin && fin.exitShatterType === 'function' && fin.bodyExiting === false &&
    fin.html && typeof fin.html.className === 'string' && !/mj-exiting/.test(fin.html.className)
  );

  // ---- 自动更新 UI 合成事件探针 / 面板布局 / 浏览器隐藏 ----
  const updateProbe = probes.update || null;
  const updateIso = updateProbe && updateProbe.isolation ? updateProbe.isolation : null;
  const updateUi = updateProbe && updateProbe.ui ? updateProbe.ui : null;
  const uiSteps = (updateUi && updateUi.steps) || {};
  const uiBefore = uiSteps.disabledBefore || {};
  const uiAvailable = uiSteps.available || {};
  const uiDownloading = uiSteps.downloading || {};
  const uiReady = uiSteps.ready || {};
  const uiError = uiSteps.error || {};
  const uiDisabled = uiSteps.disabledAfter || {};
  const progressWidth42 = String(uiDownloading.progressWidth || '').replace(/\s+/g, '') === '42%';

  const updateUiProbeOk = !!(
    updateUi && !updateUi.error &&
    Array.isArray(updateUi.wins) && updateUi.wins.length === 0 &&
    Array.isArray(updateUi.dispatchErrors) && updateUi.dispatchErrors.every((x) => x === null) &&
    uiAvailable.sectionPresent === true &&
    uiAvailable.sectionVisible === true &&
    typeof uiAvailable.titleText === 'string' && uiAvailable.titleText.includes('v9.9.9') &&
    typeof uiAvailable.primaryText === 'string' && uiAvailable.primaryText.includes('立即更新') &&
    uiAvailable.primaryDisabled === false &&
    uiAvailable.notesVisible === true &&
    uiDownloading.sectionPresent === true &&
    uiDownloading.sectionVisible === true &&
    uiDownloading.progressVisible === true &&
    progressWidth42 &&
    uiDownloading.primaryDisabled === true &&
    uiReady.sectionPresent === true &&
    uiReady.sectionVisible === true &&
    typeof uiReady.titleText === 'string' && uiReady.titleText.includes('v9.9.9') && uiReady.titleText.includes('已就绪') &&
    typeof uiReady.primaryText === 'string' && uiReady.primaryText.includes('立即更新') &&
    uiReady.primaryDisabled === false &&
    uiError.sectionPresent === true &&
    uiError.sectionVisible === true &&
    typeof uiError.primaryText === 'string' && uiError.primaryText.replace(/\s+/g, '') === '重试' &&
    typeof uiError.subText === 'string' && uiError.subText.includes('校验失败') &&
    uiDisabled.sectionPresent === true &&
    uiDisabled.sectionVisible === false &&
    updateUi.restored === true
  );

  // 面板高度：更新区显示时应增大（若基线已达 max-height 则至少保持不缩小），隐藏后高度复原；#btn-toggle-ui 仍可命中
  const panelClampedAtMax =
    isNum(uiBefore.panelHeight) && isNum(uiBefore.panelMaxHeightPx) &&
    uiBefore.panelHeight >= uiBefore.panelMaxHeightPx - 2;
  const panelHeightGrew =
    isNum(uiBefore.panelHeight) && isNum(uiAvailable.panelHeight) &&
    uiAvailable.panelHeight > uiBefore.panelHeight + 4;
  const panelHeightClampedOk =
    panelClampedAtMax && isNum(uiAvailable.panelHeight) && uiAvailable.panelHeight >= uiBefore.panelHeight - 2;
  const panelHeightRestored =
    isNum(uiBefore.panelHeight) && isNum(uiDisabled.panelHeight) &&
    Math.abs(uiDisabled.panelHeight - uiBefore.panelHeight) <= 2;
  const updatePanelLayoutOk = !!(
    updateUi && !updateUi.error &&
    uiAvailable.sectionVisible === true &&
    uiAvailable.bannerVisible === true &&
    uiAvailable.primaryVisible === true &&
    (panelHeightGrew || panelHeightClampedOk) &&
    uiAvailable.toggleHit === true &&
    uiDisabled.sectionVisible === false &&
    panelHeightRestored
  );

  // 浏览器独立预览：静态 index.html 中 #update-section 不存在或初始带 hidden，且当前页面不可见
  const updateBrowserHiddenOk = !!(
    updateIso && !updateIso.error && !updateIso.fetchError &&
    updateIso.htmlFetched === true &&
    updateIso.visible === false &&
    (updateIso.htmlSectionPresent === true ? updateIso.htmlSectionHidden === true : true)
  );

  return {
    hrefOk: pageState.href === EXPECTED_HREF,
    titleOk: pageState.title === EXPECTED_TITLE,
    canvasPresent,
    canvasSizeOk: sizeOk,
    canvasExpectation: { viewport: vs, devicePixelRatio: dpr, pixelRatio: ratio, expected: [expectedW, expectedH], actual: cs },
    webglOk: typeof pageState.glVersion === 'string' && pageState.glVersion.trim().length > 0 && !pageState.glError,
    panelPresent: pageState.panelPresent === true,
    panelTextOk: pageState.panelHasText === true,
    preloadApplied: !!(preload.envObject && preload.style && preload.wrapperClass),
    fxApiOk: !!(fx.api === true),
    fxCanvasOk: !!(fx.canvas === true && fx.canvasPointerEvents === 'none'),
    fxCanvasCountOk: pageState.canvasCount === 2,
    fxCursorThemeOk,
    fxCursorHostNoHideOk,
    fxApiNamesOk,
    togglesPresentOk,
    togglesInitialStateOk,
    vignetteOk,
    layoutConfigOk,
    fxPointerOk,
    hostBridgeOk,
    cursorToggleHostOk,
    perfToggleOk,
    fullscreenPauseOk,
    exitShatterGuardOk,
    updateUiProbeOk,
    updatePanelLayoutOk,
    updateBrowserHiddenOk,
    faviconOk,
    noExceptions: errors.exceptions.length === 0,
    noConsoleErrors: errors.consoleErrors.length === 0,
    noLogErrors: errors.logErrors.length === 0,
    noFailedRequests: errors.failedRequests.length === 0,
    noBadResponses: errors.badResponses.length === 0,
    screenshotOk: !!(screenshot && screenshot.ok),
  };
}

// 测试隔离下不应出现的真实系统光标操作/失败日志（MIJING_TEST_NO_SYSTEM_CURSOR=1 时宿主应跳过真实 apply/restore）
const FORBIDDEN_CURSOR_LOG_PATTERNS = [
  /\[cursor\] apply arrow=/,
  /\[cursor\] resource missing/,
  /\[cursor\] write cursor failed/,
  /\[cursor\] load cursor failed/,
  /\[cursor\] set system cursor failed/,
  /\[cursor\] apply cursor exception/,
  /\[cursor\] restore exception/,
  /\[cursor\] restore call returned false/,
  /\[cursor\] persist setting/,
  /\[cursor\] restored reason=(?!hard\b)/,
];

/**
 * 汇总本轮 host.log 新增行的关键标记与违规行。
 * 只读取本次测试期间新增日志（由 captureLogMarker/readHostLogSince 划定范围）。
 */
function analyzeHostLogRun(logRun) {
  const lines = logRun && Array.isArray(logRun.lines) ? logRun.lines : [];
  const count = (needle) => lines.filter((l) => l.includes(needle)).length;
  const warnErrorLines = lines.filter((l) => /\[(WARN|ERROR)\]/.test(l));
  const forbiddenCursorLines = lines.filter(
    (l) => l.includes('[cursor]') && FORBIDDEN_CURSOR_LOG_PATTERNS.some((re) => re.test(l))
  );
  // 更新隔离：默认 MIJING_TEST_NO_UPDATE=1 时只应有 disabled 一行，且不得出现真实 GitHub 域名（未联网）
  const updateLines = lines.filter((l) => l.includes('[update]'));
  const githubDomainLines = lines.filter((l) => /api\.github\.com|githubusercontent\.com|github\.com/i.test(l));
  return {
    lineCount: lines.length,
    totalNewLines: logRun && typeof logRun.totalNewLines === 'number' ? logRun.totalNewLines : lines.length,
    truncated: !!(logRun && logRun.truncated),
    initializedEnabled: count('[cursor] initialized enabled=1') > 0,
    testModeSkipApplyCount: count('[cursor] test-mode skip-apply enabled=1'),
    testModeSkipRestorePageCount: count('[cursor] test-mode skip-restore reason=page'),
    enabledOffPageCount: count('[cursor] enabled=0 source=page'),
    enabledOnPageCount: count('[cursor] enabled=1 source=page'),
    restoredHardCount: count('[cursor] restored reason=hard'),
    cursorLineCount: lines.filter((l) => l.includes('[cursor]')).length,
    fullscreenLineCount: lines.filter((l) => l.includes('[fullscreen]')).length,
    updateDisabledCount: count('[update] disabled (MIJING_TEST_NO_UPDATE=1)'),
    updateLineCount: updateLines.length,
    githubDomainLines,
    updateLines: updateLines.slice(-40),
    warnErrorLines,
    forbiddenCursorLines,
    cursorLines: lines.filter((l) => l.includes('[cursor]')).slice(-40),
  };
}

/**
 * 宿主日志 / --restore-cursors CLI / 清理相关检查（在 cleanup 完成、读取本轮新增日志后调用）。
 */
function evaluateHostChecks({ errors, hostLogRun, cleanup, cleanupLog, featureProbes }) {
  const log = analyzeHostLogRun(hostLogRun);
  const probes = featureProbes || {};
  const cli = probes.cursorCli || null;
  const cleanupLines = cleanupLog && Array.isArray(cleanupLog.lines) ? cleanupLog.lines : [];
  const cleanupRestoredHard = cleanupLines.some((l) => l.includes('[cursor] restored reason=hard'));

  const logErrors = errors && Array.isArray(errors.logErrors) ? errors.logErrors : null;
  const cursorLogOk = !!(
    log.initializedEnabled &&
    log.enabledOffPageCount >= 1 &&
    log.enabledOnPageCount >= 1
  );
  const cursorTestModeLogOk = !!(
    log.testModeSkipApplyCount >= 1 &&
    log.testModeSkipRestorePageCount >= 1 &&
    log.forbiddenCursorLines.length === 0
  );
  const cursorRestoreLogOk = !!(cleanupRestoredHard && log.restoredHardCount >= 1);
  const cursorCleanupOk = !!(cleanup && cleanup.cursorRestore && cleanup.cursorRestore.ok === true);
  const cursorCliOk = !!(
    cli && cli.ok === true && cli.exit === 0 &&
    cli.restoredLog === true && cli.noStartupLog === true &&
    Array.isArray(cli.warnErrorLines) && cli.warnErrorLines.length === 0 &&
    cli.hostStillAlive === true && cli.hostCount === 1 &&
    Array.isArray(cli.extraHostPids) && cli.extraHostPids.length === 0 &&
    isNumLite(cli.durationMs) && cli.durationMs < 5000
  );
  // 更新隔离：默认 MIJING_TEST_NO_UPDATE=1 时日志只应有 disabled 行、无真实 GitHub 域名访问，页面更新区不可见
  const updateIso = probes.update && probes.update.isolation ? probes.update.isolation : null;
  const updateIsolationOk = !!(
    log.updateDisabledCount >= 1 &&
    log.githubDomainLines.length === 0 &&
    updateIso && !updateIso.error &&
    updateIso.visible === false
  );
  return {
    noLogErrors: !!(logErrors && logErrors.length === 0 && log.warnErrorLines.length === 0),
    cursorLogOk,
    cursorTestModeLogOk,
    cursorRestoreLogOk,
    cursorCleanupOk,
    cursorCliOk,
    updateIsolationOk,
  };
}

function isNumLite(v) {
  return typeof v === 'number' && isFinite(v);
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) }, null, 2));
    console.log('SMOKE_FAILED');
    process.exitCode = 1;
    return;
  }
  const { exe, port } = args;

  const report = {
    mode: 'native host smoke',
    exe,
    port,
    startedAt: new Date().toISOString(),
    reloadUsed: true,
    timings: {},
    precheck: null,
    pageState: null,
    checks: {},
    errors: null,
    network: null,
    screenshot: null,
    featureProbes: null,
    cleanup: null,
    cleanupLog: null,
    hostLog: null,
    hostLogTail: null,
    fatalError: null,
    ok: false,
  };

  // ---- 启动前检查：不干扰已在运行的宿主（绝不结束别人的进程）----
  const pre = getResiduals();
  report.precheck = {
    hosts: pre.hosts,
    webviews: pre.webviews.map((w) => ({ pid: w.pid, ppid: w.ppid, commandLine: truncate(w.commandLine, 240) })),
  };
  if (pre.hosts.length > 0 || pre.webviews.length > 0) {
    const msgs = [];
    if (pre.hosts.length > 0) {
      msgs.push(
        `检测到已有「${HOST_PROCESS_NAME}」宿主进程在运行 (PID: ${pre.hosts.map((h) => h.pid).join(', ')})，` +
          '单实例机制会导致新进程立即退出；请先手动退出该实例后重试（本脚本不会结束其他进程）。'
      );
    }
    if (pre.webviews.length > 0) {
      msgs.push(
        `检测到与 UDF (${UDF_DIR}) 关联的 msedgewebview2 残留进程 (PID: ${pre.webviews.map((w) => w.pid).join(', ')})，请先排查清理后重试。`
      );
    }
    report.error = msgs.join(' ');
    console.log(JSON.stringify(report, null, 2));
    console.log('SMOKE_FAILED');
    process.exitCode = 1;
    return;
  }

  let child = null;
  let cdp = null;
  // 记录本轮启动前 host.log 的字节位置，清理后只校验本次运行新增的日志
  const logMarker = captureLogMarker();

  try {
    const tLaunch = nowMs();
    child = launchHost({ exe, port });
    report.pid = child.pid;

    const target = await waitForTarget(port, 30000, { child, pollMs: 200 });
    report.timings.spawnToTargetMs = nowMs() - tLaunch;

    cdp = await connect(target.webSocketDebuggerUrl);

    const errors = {
      exceptions: [],
      consoleErrors: [],
      logErrors: [],
      failedRequests: [],
      badResponses: [],
    };
    const net = {
      requestCount: 0,
      responseCount: 0,
      favicon: [],
      staleCanceled: [],
      requestUrlById: new Map(),
    };
    const postReloadRequestIds = new Set();
    let reloadPhase = false;

    cdp.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      const desc = d.exception && (d.exception.description || d.exception.value);
      errors.exceptions.push(
        truncate(`${d.text || 'exception'} ${desc || ''} ${d.url || ''}:${d.lineNumber ?? ''}`.trim(), 600)
      );
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      // 仅 error 记错；debug / log / warn 等忽略
      if (p.type === 'error') {
        const text = (p.args || [])
          .map((a) => (a.value !== undefined ? String(a.value) : a.description || ''))
          .join(' ');
        errors.consoleErrors.push(truncate(text, 600));
      }
    });
    cdp.on('Log.entryAdded', (p) => {
      const e = p.entry || {};
      if (e.level === 'error') {
        errors.logErrors.push(truncate(`[${e.source || ''}] ${e.text || ''} ${e.url || ''}`.trim(), 600));
      }
    });
    cdp.on('Network.requestWillBeSent', (p) => {
      net.requestCount++;
      const url = (p.request && p.request.url) || '';
      net.requestUrlById.set(p.requestId, url);
      if (reloadPhase) postReloadRequestIds.add(p.requestId);
    });
    cdp.on('Network.responseReceived', (p) => {
      net.responseCount++;
      const r = p.response || {};
      const url = r.url || net.requestUrlById.get(p.requestId) || '';
      if (/favicon/i.test(url)) {
        net.favicon.push({ url, status: r.status, mimeType: r.mimeType || '', fromDiskCache: !!r.fromDiskCache });
      }
      if (r.status >= 400) {
        errors.badResponses.push({ status: r.status, url: truncate(url, 300) });
      }
    });
    cdp.on('Network.loadingFailed', (p) => {
      const url = net.requestUrlById.get(p.requestId) || '';
      const rec = {
        errorText: p.errorText || '',
        type: p.type || '',
        canceled: !!p.canceled,
        url: truncate(url, 300),
      };
      // reload 开始前发起、被 reload 取消的旧请求不计为失败
      if (reloadPhase && !postReloadRequestIds.has(p.requestId)) {
        net.staleCanceled.push(rec);
      } else {
        errors.failedRequests.push(
          truncate(`${rec.errorText} ${rec.type} ${rec.canceled ? '(canceled) ' : ''}${rec.url}`.trim(), 400)
        );
      }
    });

    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    // 重新加载以捕获从加载第一刻起的错误；原生宿主通过 AddScriptToExecuteOnDocumentCreatedAsync 注入 preload，
    // reload 后应继续生效（下方 preloadApplied 检查会实测验证）。
    let loadFired = false;
    const loadPromise = new Promise((resolve) => {
      const un = cdp.on('Page.loadEventFired', () => {
        loadFired = true;
        un();
        resolve(true);
      });
      setTimeout(() => {
        un();
        resolve(false);
      }, 15000);
    });
    const tReload = nowMs();
    reloadPhase = true;
    await cdp.send('Page.reload', { ignoreCache: true });
    await loadPromise;
    report.reload = { loadEventFired: loadFired };

    // 等待 canvas / WebGL / 面板就绪
    const readyDeadline = Date.now() + 20000;
    let pageState = null;
    while (Date.now() < readyDeadline) {
      try {
        pageState = await readPageState(cdp);
        if (pageState.ready) break;
      } catch (e) {
        pageState = { ready: false, errorText: String(e && e.message ? e.message : e) };
      }
      await sleep(200);
    }
    report.timings.reloadToReadyMs = nowMs() - tReload;

    // 稳定 1.5s：等待 loader 淡出、首屏渲染完成以及延迟错误出现
    await sleep(1500);
    pageState = await readPageState(cdp);
    report.pageState = pageState;

    // 隐藏首次使用引导卡片（约 1.1s 后自动弹出），避免其进入冒烟截图
    try {
      await evalPage(cdp, 'window.__MJ_FX__ && window.__MJ_FX__.hideOnboarding(true)');
      await sleep(500);
    } catch (e) {
      errors.logErrors.push('隐藏引导卡片失败: ' + truncate(String(e && e.message ? e.message : e), 300));
    }

    // favicon 显式校验（no-store，确保拿到真实状态码）
    let faviconFetch = null;
    try {
      const raw = await evalPage(
        cdp,
        `fetch('/favicon.ico', { cache: 'no-store' }).then(r => r.arrayBuffer().then(b => JSON.stringify({
          status: r.status,
          contentType: r.headers.get('content-type'),
          bytes: b.byteLength,
          magic: Array.from(new Uint8Array(b.slice(0, 4))),
          url: r.url
        })))`
      );
      faviconFetch = JSON.parse(raw);
    } catch (e) {
      errors.logErrors.push('favicon 校验失败: ' + truncate(String(e && e.message ? e.message : e), 300));
    }
    report.network = {
      requestCount: net.requestCount,
      responseCount: net.responseCount,
      faviconRequests: net.favicon,
      faviconFetch,
      staleCanceledCount: net.staleCanceled.length,
      staleCanceledSample: net.staleCanceled.slice(0, 3),
    };

    // 截图
    let screenshot = { ok: false, path: SCREENSHOT_PATH, bytes: 0 };
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(SCREENSHOT_PATH), { recursive: true });
      const buf = Buffer.from(shot.data, 'base64');
      fs.writeFileSync(SCREENSHOT_PATH, buf);
      const pngOk = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      screenshot = { ok: pngOk, path: SCREENSHOT_PATH, bytes: buf.length };
    } catch (e) {
      errors.logErrors.push('screenshot failed: ' + truncate(String(e && e.message ? e.message : e), 300));
    }
    report.screenshot = screenshot;

    // 光标探测：安排在截图完成之后，避免主题切换/测试光标进入冒烟截图。
    // 宿主探测内部会在复位后等待 500ms 让准星 alpha 淡出，再进入 cleanup。
    // 探测前先识别当前初始主题 key，供探测异常或未恢复时兜底切回初始主题。
    let initialThemeKeyFallback = null;
    try {
      const rawVars = await evalPage(cdp, READ_CURSOR_VARS_EXPR);
      const vars = JSON.parse(rawVars);
      initialThemeKeyFallback = identifyThemeKey(vars.cursor, vars.pointer);
    } catch {
      /* 读取失败时兜底退回默认主题 */
    }
    const cursorProbe = { theme: null, host: null };
    try {
      const raw = await evalPage(cdp, CURSOR_THEME_PROBE_EXPR);
      cursorProbe.theme = JSON.parse(raw);
    } catch (e) {
      cursorProbe.theme = { error: 'probe failed: ' + String(e && e.message ? e.message : e) };
      errors.logErrors.push('光标主题探测失败: ' + truncate(String(e && e.message ? e.message : e), 300));
    }
    // 兜底恢复：探测异常或探测结果未恢复到初始快照时，切回初始主题，避免页面停留在被测切换态。
    try {
      const themeResult = cursorProbe.theme || {};
      const restoredToInitial = !themeResult.error
        && themeResult.restoreAttempted === true
        && themeResult.restoredMatchesInitial === true;
      if (!restoredToInitial) {
        const restoreKey = themeResult.initialThemeKey || initialThemeKeyFallback || 'obsidianGold';
        await evalPage(
          cdp,
          'window.__MJ_FX__ && window.__MJ_FX__.setTheme && window.__MJ_FX__.setTheme(' + JSON.stringify(restoreKey) + ')'
        );
      }
    } catch {
      /* 主题恢复兜底失败时记录到主题探测结果即可 */
    }
    try {
      const raw = await evalPage(cdp, CURSOR_HOST_PROBE_EXPR);
      cursorProbe.host = JSON.parse(raw);
    } catch (e) {
      cursorProbe.host = { error: 'probe failed: ' + String(e && e.message ? e.message : e) };
      errors.logErrors.push('宿主光标探测失败: ' + truncate(String(e && e.message ? e.message : e), 300));
    }
    pageState.cursorProbe = cursorProbe;

    // ---- 黑曜鎏金增量探测（截图/主题/光标探测之后，保持截图干净）----
    const featureProbes = {
      initial: null,
      pointer: null,
      cursorToggle: null,
      perfToggle: null,
      fullscreenPause: null,
      finalSnapshot: null,
      cursorCli: null,
    };
    const runFeatureProbe = async (name, expr) => {
      try {
        return JSON.parse(await evalPage(cdp, expr));
      } catch (e) {
        const msg = String(e && e.message ? e.message : e);
        errors.logErrors.push('功能探测失败(' + name + '): ' + truncate(msg, 300));
        return { error: 'probe failed: ' + msg };
      }
    };
    featureProbes.initial = await runFeatureProbe('initial', FEATURE_SNAPSHOT_EXPR);
    featureProbes.pointer = await runFeatureProbe('pointer', POINTER_PROBE_EXPR);
    featureProbes.cursorToggle = await runFeatureProbe('cursorToggle', CURSOR_TOGGLE_PROBE_EXPR);
    await sleep(150);
    featureProbes.perfToggle = await runFeatureProbe('perfToggle', PERF_TOGGLE_PROBE_EXPR);
    await sleep(100);
    featureProbes.fullscreenPause = await runFeatureProbe('fullscreenPause', FULLSCREEN_PAUSE_PROBE_EXPR);
    featureProbes.finalSnapshot = await runFeatureProbe('finalSnapshot', FEATURE_SNAPSHOT_EXPR);

    // ---- 自动更新：隔离探测 + UI 合成事件探测（宿主默认 MIJING_TEST_NO_UPDATE=1，不联网）----
    const updateIsolationProbe = await runFeatureProbe('updateIsolation', UPDATE_ISOLATION_PROBE_EXPR);
    const updateUiProbe = await runFeatureProbe('updateUiProbe', UPDATE_UI_PROBE_EXPR);
    featureProbes.update = {
      isolation: updateIsolationProbe,
      browserHidden: {
        htmlFetched: updateIsolationProbe && updateIsolationProbe.htmlFetched === true,
        htmlSectionPresent: !!(updateIsolationProbe && updateIsolationProbe.htmlSectionPresent === true),
        htmlSectionHidden: !!(updateIsolationProbe && updateIsolationProbe.htmlSectionHidden === true),
        fetchError: (updateIsolationProbe && updateIsolationProbe.fetchError) || null,
      },
      ui: updateUiProbe,
    };

    // ---- --restore-cursors CLI 验证（宿主仍存活期间）：exit 0、不启动 UI/不抢单实例、日志 restored reason=hard ----
    try {
      const tCli = nowMs();
      const cliMarker = captureLogMarker();
      const cliRestore = restoreSystemCursors(exe);
      const cliLog = readHostLogSince(cliMarker);
      let residAfterCli = null;
      let residErr = null;
      try {
        residAfterCli = getResiduals();
      } catch (e) {
        residErr = String(e && e.message ? e.message : e);
      }
      const cliRestoredLog = cliLog.lines.some((l) => l.includes('[cursor] restored reason=hard'));
      const cliWarnError = cliLog.lines.filter((l) => /\[(WARN|ERROR)\]/.test(l));
      const cliNoStartup = !cliLog.lines.some((l) =>
        /=== 秘境星仪|\[host\] startup|\[tray\]|\[wallpaper\]|\[single-instance\]|WebView2 Runtime version=/.test(l)
      );
      const hostStillAlive = child.exitCode === null && child.signalCode === null;
      const hostPids = residAfterCli ? residAfterCli.hosts.map((h) => h.pid) : [];
      const extraHostPids = hostPids.filter((p) => p !== child.pid);
      const cliOk = !!(
        cliRestore.ok && cliRestore.exit === 0 &&
        cliRestoredLog && cliNoStartup &&
        cliWarnError.length === 0 &&
        residAfterCli && hostStillAlive &&
        residAfterCli.hosts.length === 1 && residAfterCli.hosts[0].pid === child.pid &&
        extraHostPids.length === 0 &&
        isNumLite(cliRestore.durationMs) && cliRestore.durationMs < 5000
      );
      featureProbes.cursorCli = {
        ok: cliOk,
        exit: cliRestore.exit,
        restoreOk: cliRestore.ok,
        durationMs: cliRestore.durationMs,
        totalMs: nowMs() - tCli,
        restoredLog: cliRestoredLog,
        noStartupLog: cliNoStartup,
        warnErrorLines: cliWarnError,
        hostStillAlive,
        hostCount: residAfterCli ? residAfterCli.hosts.length : null,
        hostPids,
        extraHostPids,
        webviewCountAfter: residAfterCli ? residAfterCli.webviews.length : null,
        logTruncated: !!cliLog.truncated,
        logLines: cliLog.lines.slice(-20),
        residualError: residErr,
        error: cliRestore.error || cliLog.error || residErr || null,
      };
    } catch (e) {
      const msg = String(e && e.message ? e.message : e);
      featureProbes.cursorCli = { ok: false, error: msg };
      errors.logErrors.push('--restore-cursors 验证失败: ' + truncate(msg, 300));
    }
    pageState.featureProbes = featureProbes;
    report.featureProbes = featureProbes;

    report.errors = errors;
    report.checks = evaluateChecks(pageState, errors, { network: net.favicon, fetch: faviconFetch }, screenshot);
  } catch (e) {
    report.fatalError = String((e && e.stack) || e);
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {
        /* ignore */
      }
      cdp = null;
    }
    if (child) {
      const cleanupMarker = captureLogMarker();
      report.cleanup = await terminateHost(child);
      report.cleanupLog = readHostLogSince(cleanupMarker, { maxLines: 200 });
      child = null;
    }
  }

  report.checks.cleanupOk = !!(report.cleanup && report.cleanup.ok);
  const hostLogRun = readHostLogSince(logMarker);
  report.hostLog = analyzeHostLogRun(hostLogRun);
  Object.assign(
    report.checks,
    evaluateHostChecks({
      errors: report.errors,
      hostLogRun,
      cleanup: report.cleanup,
      cleanupLog: report.cleanupLog,
      featureProbes: report.featureProbes,
    })
  );
  report.hostLogTail = readHostLogTail(20);
  report.ok = !report.fatalError && REQUIRED_CHECKS.every((k) => report.checks[k] === true);

  console.log(JSON.stringify(report, null, 2));
  console.log(report.ok ? 'SMOKE_OK' : 'SMOKE_FAILED');
  process.exitCode = report.ok ? 0 : 1;
}

module.exports = {
  ROOT,
  DEFAULT_EXE,
  DEFAULT_PORT,
  HOST_PROCESS_NAME,
  APP_URL_PREFIX,
  UDF_DIR,
  HOST_LOG,
  SCREENSHOT_PATH,
  sleep,
  nowMs,
  truncate,
  ps,
  getResiduals,
  readHostLogTail,
  captureLogMarker,
  readHostLogSince,
  analyzeHostLogRun,
  parseArgs,
  buildHostEnv,
  restoreSystemCursors,
  launchHost,
  killTree,
  waitForChildExit,
  terminateHost,
  waitForTarget,
  connect,
  evalPage,
  readPageState,
  PAGE_STATE_EXPR,
};

if (require.main === module) {
  main().catch((e) => {
    console.log(JSON.stringify({ ok: false, fatalError: String((e && e.stack) || e) }, null, 2));
    console.log('SMOKE_FAILED');
    process.exitCode = 1;
  });
}
