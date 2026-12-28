#!/usr/bin/env node
/**
 * 冒烟测试：启动 Electron（开发态或打包后的 exe），通过 CDP 验证：
 *   - 页面以 app://local/index.html 加载
 *   - 无模块加载 / JS 运行时错误
 *   - canvas 已创建且 WebGL 上下文可用
 *   - 输出截图到 release/smoke-preview.png
 *
 * 用法：
 *   node scripts/smoke.js                # 启动 node_modules 中的 electron + 仓库根目录
 *   node scripts/smoke.js --exe <path>   # 启动打包后的 exe
 */
'use strict';

const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const PORT = 9333;
const ROOT = path.resolve(__dirname, '..');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseArgs() {
  const argv = process.argv.slice(2);
  let exe = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--exe' && argv[i + 1]) exe = path.resolve(argv[++i]);
  }
  return { exe };
}

function launch({ exe }) {
  const dbgFlag = `--remote-debugging-port=${PORT}`;
  if (exe) {
    if (!fs.existsSync(exe)) throw new Error(`exe 不存在: ${exe}`);
    return spawn(exe, [dbgFlag], { cwd: path.dirname(exe), stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const electronPath = require('electron'); // 返回 electron.exe 路径
  return spawn(electronPath, [ROOT, dbgFlag], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
}

async function waitForTarget(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && typeof t.url === 'string' && t.url.startsWith('app://local'));
      if (page && page.webSocketDebuggerUrl) return page;
      lastErr = new Error('page target not ready: ' + JSON.stringify(list.map((t) => [t.type, t.url])));
    } catch (e) {
      lastErr = e;
    }
    await sleep(250);
  }
  throw new Error('等待 CDP target 超时: ' + (lastErr && lastErr.message));
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const events = [];
    let seq = 0;

    ws.addEventListener('open', () => resolve({ ws, send, on, events }));
    ws.addEventListener('error', (e) => reject(new Error('WebSocket error: ' + (e.message || 'unknown'))));
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      } else if (msg.method) {
        events.push(msg);
      }
    });

    function send(method, params = {}) {
      return new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    function on(method, fn) {
      // 简单事件订阅：在事件到达时调用
      const origPush = events.push.bind(events);
      events.push = (...args) => {
        for (const m of args) if (m && m.method === method) fn(m.params);
        return origPush(...args);
      };
    }
  });
}

async function main() {
  const { exe } = parseArgs();
  const child = launch({ exe });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d.toString()));
  child.stderr.on('data', (d) => (stderr += d.toString()));

  let code = 0;
  let cdp = null;
  try {
    const target = await waitForTarget(30000);
    cdp = await connect(target.webSocketDebuggerUrl);

    const errors = {
      exceptions: [],
      logErrors: [],
      consoleErrors: [],
      failedRequests: [],
    };

    cdp.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      errors.exceptions.push((d.text || 'exception') + ' ' + (d.exception && d.exception.description ? d.exception.description : ''));
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        errors.consoleErrors.push((p.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
    cdp.on('Log.entryAdded', (p) => {
      const e = p.entry || {};
      if (e.level === 'error') errors.logErrors.push(`[${e.source}] ${e.text} ${e.url || ''}`);
    });
    cdp.on('Network.loadingFailed', (p) => {
      errors.failedRequests.push(`${p.errorText} ${p.type || ''} ${p.requestId || ''}`.trim());
    });

    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');

    // 重新加载，确保从加载第一刻起的错误都能被捕获
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(6000);

    const evalRes = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      awaitPromise: true,
      expression: `(() => {
        const c = document.querySelector('canvas');
        let glVersion = null, glRenderer = null;
        try {
          const g = c && (c.getContext('webgl2') || c.getContext('webgl'));
          if (g) {
            glVersion = g.getParameter(g.VERSION);
            glRenderer = g.getParameter(g.RENDERER);
          }
        } catch (e) { glVersion = 'error: ' + e.message; }
        const resources = performance.getEntriesByType('resource').map(r => r.name);
        return JSON.stringify({
          href: location.href,
          origin: location.origin,
          title: document.title,
          canvasCount: document.querySelectorAll('canvas').length,
          canvasSize: c ? [c.width, c.height] : null,
          glVersion,
          glRenderer,
          // 注：自定义 app:// 协议不一定记录到 performance 资源计时，仅作参考
          threeLoaded: resources.some(n => n.includes('three.module.js')),
          panelPresent: document.body.innerText.includes('控制台'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
        });
      })()`,
    });
    const pageState = JSON.parse(evalRes.result.value);

    // 截图
    let shotPath = null;
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const outDir = path.join(ROOT, 'release');
      fs.mkdirSync(outDir, { recursive: true });
      shotPath = path.join(outDir, 'smoke-preview.png');
      fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
    } catch (e) {
      errors.logErrors.push('screenshot failed: ' + e.message);
    }

    const report = {
      mode: exe ? `packaged exe: ${exe}` : 'dev: electron .',
      pageState,
      errors,
      screenshot: shotPath,
      mainStderrTail: stderr.split(/\r?\n/).filter(Boolean).slice(-15),
    };
    console.log(JSON.stringify(report, null, 2));

    const ok =
      pageState.canvasCount > 0 &&
      pageState.panelPresent &&
      !!pageState.glVersion &&
      errors.exceptions.length === 0 &&
      errors.logErrors.length === 0 &&
      errors.consoleErrors.length === 0;

    if (!ok) code = 1;
    console.log(ok ? 'SMOKE_OK' : 'SMOKE_FAILED');
  } catch (err) {
    console.error('SMOKE_ERROR:', err && err.stack ? err.stack : err);
    console.error('main stdout:', stdout);
    console.error('main stderr:', stderr);
    code = 1;
  } finally {
    try {
      if (cdp && cdp.ws) cdp.ws.close();
    } catch {}
    // 结束 Electron 进程树，避免常驻
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {}
  }
  process.exit(code);
}

main();
