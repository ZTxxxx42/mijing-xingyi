#!/usr/bin/env node
/**
 * 冒烟测试（原生宿主版 2.1.0）：启动 dist\秘境星仪\秘境星仪.exe，通过 CDP 验证：
 *   - 页面以 https://app.local/index.html 加载、标题正确
 *   - reload 后 preload 仍被注入（文档创建脚本），无 JS 异常 / console error / log error
 *   - 无网络失败、无 4xx/5xx 响应，favicon.ico 返回 200
 *   - canvas 存在且尺寸与视口/DPI 匹配，WebGL 版本非空
 *   - #control-panel 控制台面板存在且含「控制台」文案
 *   - 运行时特效层就绪：__MJ_FX__ API 存在、#mj-fx-canvas 不拦截输入、页面 canvas 共 2 个
 *   - 截图保存到 release/smoke-preview-native.png
 *   - 结束时仅结束本次启动的进程树，并确认无「秘境星仪」与本次 UDF 关联的 msedgewebview2 残留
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
  'faviconOk',
  'noExceptions',
  'noConsoleErrors',
  'noLogErrors',
  'noFailedRequests',
  'noBadResponses',
  'screenshotOk',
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
  return {
    ...baseEnv,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: prev ? `${flag} ${prev}` : flag,
  };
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
async function terminateHost(child) {
  const pid = child && child.pid ? child.pid : null;
  let taskkillExit = null;
  if (pid) taskkillExit = killTree(pid);
  const childExited = await waitForChildExit(child, 5000);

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
    faviconOk,
    noExceptions: errors.exceptions.length === 0,
    noConsoleErrors: errors.consoleErrors.length === 0,
    noLogErrors: errors.logErrors.length === 0,
    noFailedRequests: errors.failedRequests.length === 0,
    noBadResponses: errors.badResponses.length === 0,
    screenshotOk: !!(screenshot && screenshot.ok),
  };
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
    cleanup: null,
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
      report.cleanup = await terminateHost(child);
      child = null;
    }
  }

  report.checks.cleanupOk = !!(report.cleanup && report.cleanup.ok);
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
  parseArgs,
  buildHostEnv,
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
