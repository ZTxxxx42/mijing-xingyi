#!/usr/bin/env node
/**
 * 性能采样（原生宿主版 2.3.0 黑曜鎏金，零外部依赖，仅 Node 内置模块 + PowerShell 只读查询）
 *
 * 本轮增量：宿主含黑曜鎏金原生系统光标（cursors 资源 + CursorManager）、全屏应用检测、
 * 暗角遮罩与指针 API 视觉增强；每次原生采样结束均通过 exe --restore-cursors 兜底恢复系统光标，
 * 全部测量结束后再执行一次最终兜底恢复（旧 Electron 产物不支持该参数，跳过）。
 *
 * 测量项：
 *   a) 冷启动：spawn → CDP target 出现；spawn → canvas/WebGL/面板就绪（默认 3 次，可 --runs 覆盖）
 *   b) 空闲稳态内存（页面就绪后静置 6s）：宿主 WorkingSet/PrivateMemory + 子进程（通过
 *      Win32_Process ParentProcessId 递归归属，如 msedgewebview2.exe）WorkingSet 总和
 *   c) 空闲 CPU（约 10s 窗口）：宿主 + 子进程 CPU 时间增量 / 墙钟时间（单核百分比）
 *      以及页面 rAF 帧率（CDP Runtime.evaluate 统计 3s）
 *   d) dist 总大小与 exe 大小
 *   e) 仓库若存在旧 Electron 产物（release\win-unpacked）则尝试补测对比；不可运行则注明
 *
 * 结果写入 release/perf-native.txt。
 *
 * 测试隔离：原生宿主通过 smoke.launchHost → smoke.buildHostEnv 启动，默认注入
 * MIJING_TEST_NO_UPDATE=1（彻底禁用自动更新，不联网/不调度）与 MIJING_TEST_NO_SYSTEM_CURSOR=1；
 * 旧 Electron 对比进程同样注入 MIJING_TEST_NO_UPDATE=1，保证性能采样全程离线。
 *
 * 用法：
 *   node scripts/perf.js [--exe <path>] [--port 9333] [--runs 3]
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const smoke = require('./smoke.js');

const {
  ROOT,
  DEFAULT_EXE,
  DEFAULT_PORT,
  sleep,
  nowMs,
  ps,
  truncate,
  getResiduals,
  readHostLogTail,
  launchHost,
  waitForTarget,
  connect,
  evalPage,
  terminateHost,
} = smoke;

const PERF_OUT = path.join(ROOT, 'release', 'perf-native.txt');
const OLD_EXE = path.join(ROOT, 'release', 'win-unpacked', '秘境星仪.exe');
const DIST_DIR = path.join(ROOT, 'dist');
const DIST_APP_DIR = path.join(ROOT, 'dist', '秘境星仪');

function parseArgs(argv) {
  const base = smoke.parseArgs(argv);
  let runs = 3;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--runs' && argv[i + 1]) {
      runs = parseInt(argv[++i], 10);
      if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error('无效 --runs (1-10)');
    }
  }
  return { ...base, runs };
}

function arr(x) {
  if (x === null || x === undefined) return [];
  return Array.isArray(x) ? x : [x];
}

// ---------------------------------------------------------------------------
// 进程树快照（一次 PowerShell 调用内完成 t0 / 等待 / t1，墙钟用 Stopwatch）
// ---------------------------------------------------------------------------
function snapshotTree(hostPid, windowMs) {
  const script = `
$root = ${Number(hostPid)}
function SnapTree([int]$rootPid, $sw) {
  $all = Get-CimInstance Win32_Process
  $gps = Get-Process
  $ts = $sw.Elapsed.TotalSeconds
  $gmap = @{}
  foreach ($g in $gps) { $gmap[[int]$g.Id] = $g }
  $byId = @{}
  foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }
  $set = @{}
  $set[[int]$rootPid] = $true
  $changed = $true
  while ($changed) {
    $changed = $false
    foreach ($p in $all) {
      $id = [int]$p.ProcessId
      $pp = [int]$p.ParentProcessId
      if ($set.ContainsKey($pp) -and (-not $set.ContainsKey($id))) { $set[$id] = $true; $changed = $true }
    }
  }
  $rows = @()
  foreach ($id in @($set.Keys)) {
    $gp = $gmap[$id]
    if ($gp) {
      $ci = $byId[$id]
      $cmd = ''
      $ppid = 0
      if ($ci) { $cmd = [string]$ci.CommandLine; $ppid = [int]$ci.ParentProcessId }
      $cpu = 0.0
      if ($null -ne $gp.CPU) { $cpu = [double]$gp.CPU }
      $rows += [pscustomobject]@{
        pid = $id
        ppid = $ppid
        name = [string]$gp.ProcessName
        ws = [int64]$gp.WorkingSet64
        priv = [int64]$gp.PrivateMemorySize64
        cpu = $cpu
        cmd = $cmd
      }
    }
  }
  $udf = @()
  foreach ($p in $all) {
    if ($p.Name -eq 'msedgewebview2.exe' -and ([string]$p.CommandLine -like '*MijingXingyi\\WebView2*')) { $udf += [int]$p.ProcessId }
  }
  return [pscustomobject]@{ t = $ts; rows = @($rows); udfPids = @($udf) }
}
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$a = SnapTree $root $sw
Start-Sleep -Milliseconds ${Number(windowMs)}
$b = SnapTree $root $sw
[pscustomobject]@{
  t0 = $a.t
  t1 = $b.t
  wallSeconds = ($b.t - $a.t)
  s0 = @($a.rows)
  s1 = @($b.rows)
  udf0 = @($a.udfPids)
  udf1 = @($b.udfPids)
} | ConvertTo-Json -Depth 6 -Compress
`;
  const out = ps(script, windowMs + 40000);
  const raw = JSON.parse(out.trim());
  return {
    t0: Number(raw.t0),
    t1: Number(raw.t1),
    wallSeconds: Number(raw.wallSeconds),
    s0: arr(raw.s0),
    s1: arr(raw.s1),
    udf0: arr(raw.udf0).map(Number),
    udf1: arr(raw.udf1).map(Number),
  };
}

function memSummary(rows, hostPid) {
  const hostRow = rows.find((r) => r.pid === hostPid) || null;
  const children = rows.filter((r) => r.pid !== hostPid);
  const sum = (list, key) => list.reduce((acc, r) => acc + (Number(r[key]) || 0), 0);
  return {
    host: hostRow
      ? {
          pid: hostRow.pid,
          name: hostRow.name,
          wsBytes: Number(hostRow.ws),
          privBytes: Number(hostRow.priv),
          cpuSeconds: Number(hostRow.cpu),
        }
      : null,
    children: children.map((r) => ({
      pid: r.pid,
      ppid: r.ppid,
      name: r.name,
      wsBytes: Number(r.ws),
      privBytes: Number(r.priv),
      cpuSeconds: Number(r.cpu),
    })),
    childrenWsBytes: sum(children, 'ws'),
    childrenPrivBytes: sum(children, 'priv'),
    totalWsBytes: sum(rows, 'ws'),
    totalPrivBytes: sum(rows, 'priv'),
    processCount: rows.length,
    timestampSeconds: null,
  };
}

function analyzeWindow(snap, hostPid) {
  const map0 = new Map(snap.s0.map((r) => [r.pid, r]));
  const map1 = new Map(snap.s1.map((r) => [r.pid, r]));
  const ids = new Set([...map0.keys(), ...map1.keys()]);
  const perPid = [];
  for (const pid of ids) {
    const a = map0.get(pid);
    const b = map1.get(pid);
    let deltaCpuSeconds = null;
    let note = null;
    if (a && b) {
      deltaCpuSeconds = Math.max(0, Number(b.cpu) - Number(a.cpu));
    } else if (!a && b) {
      note = '窗口内新出现，瞬时 CPU 无法按增量归因（不计入）';
    } else if (a && !b) {
      note = '窗口内退出（最终值未知，不计入）';
    }
    perPid.push({
      pid,
      name: (b || a).name,
      ppid: (b || a).ppid,
      cpu0: a ? Number(a.cpu) : null,
      cpu1: b ? Number(b.cpu) : null,
      deltaCpuSeconds,
      note,
    });
  }
  perPid.sort((x, y) => (y.deltaCpuSeconds || 0) - (x.deltaCpuSeconds || 0));
  const totalDelta = perPid.reduce((acc, r) => acc + (r.deltaCpuSeconds || 0), 0);
  const hostDelta = (perPid.find((r) => r.pid === hostPid) || {}).deltaCpuSeconds || 0;
  const childrenDelta = perPid
    .filter((r) => r.pid !== hostPid)
    .reduce((acc, r) => acc + (r.deltaCpuSeconds || 0), 0);
  const wall = snap.wallSeconds;
  const tree0 = new Set(snap.s0.map((r) => r.pid));
  const tree1 = new Set(snap.s1.map((r) => r.pid));
  const udfOutsideTree = [...new Set([...snap.udf0, ...snap.udf1])].filter((p) => !tree0.has(p) && !tree1.has(p));
  return {
    wallSeconds: wall,
    t0: snap.t0,
    t1: snap.t1,
    perPid,
    totalDeltaCpuSeconds: totalDelta,
    hostDeltaCpuSeconds: hostDelta,
    childrenDeltaCpuSeconds: childrenDelta,
    totalSingleCorePercent: wall > 0 ? (totalDelta / wall) * 100 : null,
    hostSingleCorePercent: wall > 0 ? (hostDelta / wall) * 100 : null,
    childrenSingleCorePercent: wall > 0 ? (childrenDelta / wall) * 100 : null,
    memoryStart: memSummary(snap.s0, hostPid),
    memoryEnd: memSummary(snap.s1, hostPid),
    udfPidsInTree: snap.udf1.filter((p) => tree1.has(p)),
    udfPidsOutsideTree: udfOutsideTree,
  };
}

// ---------------------------------------------------------------------------
// 页面信息 / FPS
// ---------------------------------------------------------------------------
const PAGE_INFO_EXPR = `(() => {
  try {
    const c = document.querySelector('#canvas-container canvas') || document.querySelector('canvas');
    let glVersion = null, glRenderer = null;
    try {
      const g = c && (c.getContext('webgl2') || c.getContext('webgl'));
      if (g) { glVersion = g.getParameter(g.VERSION); glRenderer = g.getParameter(g.RENDERER); }
    } catch (e) { glVersion = 'error: ' + e.message; }
    return JSON.stringify({
      href: location.href,
      title: document.title,
      viewport: [window.innerWidth, window.innerHeight],
      devicePixelRatio: window.devicePixelRatio,
      screen: [screen.width, screen.height],
      screenAvailable: [screen.availWidth, screen.availHeight],
      canvasSize: c ? [c.width, c.height] : null,
      canvasClientSize: c ? [c.clientWidth, c.clientHeight] : null,
      glVersion,
      glRenderer,
      visibility: document.visibilityState,
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
      panelPresent: !!document.getElementById('control-panel'),
      preloadApplied: typeof window.__XG_ENV__ === 'object' && window.__XG_ENV__ !== null,
    });
  } catch (e) {
    return JSON.stringify({ error: String(e && e.stack || e) });
  }
})()`;

const MINIMAL_READY_EXPR = `(() => {
  try {
    const c = document.querySelector('#canvas-container canvas') || document.querySelector('canvas') || document.querySelector('canvas');
    if (!c || !(c.width > 0) || !(c.height > 0)) return JSON.stringify({ ready: false, canvas: c ? [c.width, c.height] : null });
    const g = c.getContext('webgl2') || c.getContext('webgl');
    const glVersion = g ? g.getParameter(g.VERSION) : null;
    return JSON.stringify({ ready: !!glVersion, canvasSize: [c.width, c.height], glVersion });
  } catch (e) { return JSON.stringify({ ready: false, error: String(e && e.message || e) }); }
})()`;

const FPS_EXPR = `new Promise((resolve) => {
  const hasCounter = typeof window.__mjRendered === 'number';
  const startCount = hasCounter ? window.__mjRendered : 0;
  let raf = 0;
  const start = performance.now();
  function tick() {
    raf++;
    const now = performance.now();
    const elapsed = now - start;
    if (elapsed >= 3000) {
      const frames = hasCounter ? window.__mjRendered - startCount : raf;
      resolve(JSON.stringify({
        frames,
        rafCallbacks: raf,
        mode: hasCounter ? 'render' : 'raf',
        elapsedMs: elapsed,
        fps: frames / (elapsed / 1000),
      }));
    } else {
      requestAnimationFrame(tick);
    }
  }
  requestAnimationFrame(tick);
})`;

async function waitPageReady(cdp, timeoutMs, expr, onError) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      const raw = await evalPage(cdp, expr);
      last = JSON.parse(raw);
      if (last.ready) return last;
    } catch (e) {
      last = { ready: false, error: String(e && e.message ? e.message : e) };
      if (onError) onError(last.error);
    }
    await sleep(25);
  }
  return last || { ready: false, error: 'timeout' };
}

// ---------------------------------------------------------------------------
// 冷启动
// ---------------------------------------------------------------------------
async function coldStartRun({ exe, port, runIndex }) {
  const t0 = nowMs();
  const child = launchHost({ exe, port });
  let cdp = null;
  const result = {
    run: runIndex,
    exe,
    ok: false,
    spawnToTargetMs: null,
    spawnToReadyMs: null,
    spawnToNextFrameMs: null,
    nextFrameDelayMs: null,
    ready: false,
    errors: [],
    cleanup: null,
  };
  try {
    const target = await waitForTarget(port, 30000, { child, pollMs: 25 });
    result.spawnToTargetMs = nowMs() - t0;
    result.targetUrl = target.url;

    cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    const state = await waitPageReady(cdp, 20000, smoke.PAGE_STATE_EXPR, (e) => result.errors.push(e));
    result.ready = !!state.ready;
    result.spawnToReadyMs = nowMs() - t0;
    result.pageState = state;

    // 就绪后的下一个 rAF 回调：确认渲染循环在出帧（作为“首帧可用”的补充口径）
    try {
      const tA = nowMs();
      await evalPage(cdp, `new Promise((resolve) => requestAnimationFrame(() => resolve('raf')))`);
      result.spawnToNextFrameMs = nowMs() - t0;
      result.nextFrameDelayMs = nowMs() - tA;
    } catch (e) {
      result.errors.push('rAF 检查失败: ' + String(e && e.message ? e.message : e));
    }
    result.ok = result.ready;
    if (!result.ready) result.errors.push('页面未在超时内就绪: ' + JSON.stringify(state).slice(0, 300));
  } catch (e) {
    result.errors.push(String((e && e.message) || e));
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {
        /* ignore */
      }
    }
    result.cleanup = await terminateHost(child);
  }
  if (!result.cleanup.ok) {
    result.ok = false;
    result.errors.push('清理未完全通过：仍有残留进程');
  }
  return result;
}

// ---------------------------------------------------------------------------
// 稳态（内存 / CPU / FPS）
// ---------------------------------------------------------------------------
async function steadyStateRun({ exe, port, settleMs = 6000, cpuWindowMs = 10000, fpsWindowMs = 3000, isNative = true }) {
  const t0 = nowMs();
  const child = launchHost({ exe, port });
  let cdp = null;
  const out = {
    exe,
    ok: false,
    errors: [],
    spawnToTargetMs: null,
    spawnToReadyMs: null,
    settleMs,
    cpuWindowMs,
    pageInfo: null,
    cpu: null,
    fps: null,
    cleanup: null,
  };
  try {
    const target = await waitForTarget(port, 30000, {
      child,
      pollMs: 50,
      urlPrefix: isNative ? smoke.APP_URL_PREFIX : 'app://local',
    });
    out.spawnToTargetMs = nowMs() - t0;
    cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    const state = await waitPageReady(cdp, 20000, isNative ? smoke.PAGE_STATE_EXPR : MINIMAL_READY_EXPR, (e) =>
      out.errors.push(e)
    );
    out.spawnToReadyMs = nowMs() - t0;
    if (!state.ready) {
      // 老版本页面结构可能不同，但至少 target 已可达；记录后继续，最终按实际结果报告
      out.errors.push('页面就绪检查返回未就绪: ' + JSON.stringify(state).slice(0, 300));
    }

    // 静置 6s 进入空闲稳态
    await sleep(settleMs);
    out.settleTotalMs = nowMs() - t0;

    // 进程树快照：内存（s0）+ 10s CPU 窗口（s0→s1）+ s1 内存
    const snap = snapshotTree(child.pid, cpuWindowMs);
    out.cpu = analyzeWindow(snap, child.pid);

    // 页面环境信息
    try {
      out.pageInfo = JSON.parse(await evalPage(cdp, PAGE_INFO_EXPR));
      const m = /Edg\/([\d.]+)/.exec(out.pageInfo.userAgent || '');
      out.webView2VersionFromUA = m ? m[1] : null;
    } catch (e) {
      out.errors.push('读取页面信息失败: ' + String(e && e.message ? e.message : e));
    }

    // rAF 帧率（约 3s）
    try {
      const tFps = nowMs();
      out.fps = JSON.parse(await evalPage(cdp, FPS_EXPR));
      out.fps.wallMs = nowMs() - tFps;
      out.fps.windowRequestedMs = fpsWindowMs;
    } catch (e) {
      out.errors.push('FPS 统计失败: ' + String(e && e.message ? e.message : e));
    }

    out.ready = !!state.ready;
    out.ok = out.ready && !!out.cpu;
  } catch (e) {
    out.errors.push(String((e && e.message) || e));
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {
        /* ignore */
      }
    }
    out.cleanup = await terminateHost(child);
  }
  if (!out.cleanup.ok) {
    out.ok = false;
    out.errors.push('清理未完全通过：仍有残留进程');
  }
  return out;
}

// ---------------------------------------------------------------------------
// 旧 Electron 产物对比（可选）
// ---------------------------------------------------------------------------
async function oldElectronRun({ port, settleMs = 6000, cpuWindowMs = 10000 }) {
  if (!fs.existsSync(OLD_EXE)) {
    return { available: false, note: '旧 Electron 版未在本机保留可运行产物，无实测对比' };
  }
  const t0 = nowMs();
  let stderrTail = '';
  let stdoutTail = '';
  const child = spawn(OLD_EXE, [`--remote-debugging-port=${port}`], {
    cwd: path.dirname(OLD_EXE),
    env: { ...process.env, MIJING_TEST_NO_UPDATE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: false,
  });
  child.spawnError = null;
  child.on('error', (e) => {
    child.spawnError = e;
  });
  child.stdout.on('data', (d) => {
    stdoutTail = (stdoutTail + d.toString()).slice(-3000);
  });
  child.stderr.on('data', (d) => {
    stderrTail = (stderrTail + d.toString()).slice(-3000);
  });

  let cdp = null;
  const out = {
    available: true,
    exe: OLD_EXE,
    ok: false,
    errors: [],
    spawnToTargetMs: null,
    spawnToReadyMs: null,
    pageInfo: null,
    cpu: null,
    fps: null,
    cleanup: null,
  };
  try {
    const target = await waitForTarget(port, 30000, { child, pollMs: 50, urlPrefix: 'app://local' });
    out.spawnToTargetMs = nowMs() - t0;
    out.targetUrl = target.url;

    cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    const state = await waitPageReady(cdp, 20000, MINIMAL_READY_EXPR, (e) => out.errors.push(e));
    out.spawnToReadyMs = nowMs() - t0;
    out.ready = !!state.ready;
    if (!state.ready) out.errors.push('旧 Electron 页面未就绪: ' + JSON.stringify(state).slice(0, 300));

    await sleep(settleMs);
    const snap = snapshotTree(child.pid, cpuWindowMs);
    out.cpu = analyzeWindow(snap, child.pid);

    try {
      out.pageInfo = JSON.parse(await evalPage(cdp, PAGE_INFO_EXPR));
    } catch (e) {
      out.errors.push('读取页面信息失败: ' + String(e && e.message ? e.message : e));
    }
    try {
      out.fps = JSON.parse(await evalPage(cdp, FPS_EXPR));
    } catch (e) {
      out.errors.push('FPS 统计失败: ' + String(e && e.message ? e.message : e));
    }
    out.ok = !!out.ready && !!out.cpu;
  } catch (e) {
    out.errors.push(String((e && e.message) || e));
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {
        /* ignore */
      }
    }
    // 旧 Electron 产物不支持 --restore-cursors，跳过兜底恢复避免重新拉起旧 Electron 进程
    out.cleanup = await terminateHost(child, { restoreCursors: false });
  }
  out.stderrTail = truncate(stderrTail, 800);
  out.stdoutTail = truncate(stdoutTail, 800);
  if (out.cleanup && !out.cleanup.ok) {
    out.ok = false;
    out.errors.push('清理未完全通过：仍有残留进程');
  }
  return out;
}

// ---------------------------------------------------------------------------
// 文件大小
// ---------------------------------------------------------------------------
function dirStats(dir) {
  let bytes = 0;
  let files = 0;
  if (!fs.existsSync(dir)) return { exists: false, bytes: 0, files: 0 };
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) stack.push(p);
      else if (ent.isFile()) {
        bytes += fs.statSync(p).size;
        files++;
      }
    }
  }
  return { exists: true, bytes, files };
}

// ---------------------------------------------------------------------------
// 报告格式化
// ---------------------------------------------------------------------------
function mib(bytes) {
  return (bytes / 1048576).toFixed(1);
}

function pct(v) {
  return v === null || v === undefined ? 'n/a' : v.toFixed(2) + '%';
}

function stats(list) {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    avg: sum / sorted.length,
    median: sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2,
  };
}

function formatReport(ctx) {
  const L = [];
  const { args, startedAt, finishedAt, coldRuns, steady, distStats, appStats, exeStat, oldRun, hostLog, envInfo, finalCursorRestore } = ctx;
  L.push('秘境星仪 原生宿主（C# WinForms + WebView2）性能采样报告');
  L.push('='.repeat(64));
  L.push(`采样开始: ${startedAt}`);
  L.push(`采样结束: ${finishedAt}`);
  L.push(`被测程序: ${args.exe}`);
  L.push(`CDP 端口: ${args.port}（通过环境变量 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port 注入）`);
  L.push(`测试机: ${envInfo.os} / Node ${envInfo.node} / CPU 逻辑核心数 ${envInfo.cpus}`);
  L.push(`屏幕: ${envInfo.screen || 'n/a'}${envInfo.dpiNote ? '（' + envInfo.dpiNote + '）' : ''}`);
  L.push(`WebView2 Runtime: ${envInfo.webView2 || 'n/a'}`);
  L.push('');
  L.push('口径说明:');
  L.push('  - 冷启动“CDP target 出现”: 从 spawn 宿主到 http://127.0.0.1:<port>/json/list 首次出现');
  L.push('    type=page 且 url 以 https://app.local 开头的 target；每 25ms 轮询一次（量化误差 ≤25ms）。');
  L.push('  - 冷启动“页面就绪(canvas/WebGL)”: 从 spawn 到 canvas 尺寸>0、WebGL VERSION 非空、#control-panel 存在；');
  L.push('    每 25ms 通过 Runtime.evaluate 轮询。另记录“就绪后下一帧 rAF”时间作为首帧出帧参考。');
  L.push('  - 空闲稳态内存: 页面就绪后静置 6s，取进程树快照（Win32_Process ParentProcessId 递归归属），');
  L.push('    宿主 WorkingSet64/PrivateMemorySize64 与全部子进程（msedgewebview2.exe 等）合计。');
  L.push('  - 空闲 CPU: 静置后约 10s 窗口内，宿主+全部子进程 CPU 时间（Process CPU 秒）增量 / 墙钟时间，');
  L.push('    即单核百分比（100% = 占满 1 个逻辑核心）；墙钟由 PowerShell Stopwatch 在两次采样间测得。');
  L.push('  - 渲染帧率: 空闲时通过 CDP Runtime.evaluate 在页面内统计约 3s 的实际渲染帧数（页面暴露 __mjRendered 计数，');
  L.push('    渲染循环按 ≥15.5ms 间隔节流，约 60fps 封顶；无计数的旧版则退化为统计 rAF 回调次数）。');
  L.push('  - 每次运行均仅结束本次启动的进程树（taskkill /PID <pid> /T /F），并确认无残留。');
  L.push('');

  // ---- 冷启动 ----
  L.push('[1] 冷启动时间');
  L.push('-'.repeat(64));
  const okRuns = coldRuns.filter((r) => r.ok && r.spawnToReadyMs != null);
  if (okRuns.length) {
    L.push('  次数 | spawn→target(ms) | spawn→就绪(ms) | 就绪后下一帧(ms) | rAF延迟(ms)');
    for (const r of okRuns) {
      L.push(
        `  ${String(r.run).padStart(4)} | ${String(Math.round(r.spawnToTargetMs)).padStart(16)} | ` +
          `${String(Math.round(r.spawnToReadyMs)).padStart(14)} | ` +
          `${String(r.spawnToNextFrameMs != null ? Math.round(r.spawnToNextFrameMs) : 'n/a').padStart(17)} | ` +
          `${String(r.nextFrameDelayMs != null ? r.nextFrameDelayMs.toFixed(1) : 'n/a').padStart(11)}`
      );
    }
    const stTarget = stats(okRuns.map((r) => r.spawnToTargetMs));
    const stReady = stats(okRuns.map((r) => r.spawnToReadyMs));
    const stFrame = stats(okRuns.filter((r) => r.spawnToNextFrameMs != null).map((r) => r.spawnToNextFrameMs));
    L.push('');
    L.push(
      `  spawn→target:  n=${stTarget.n} 平均 ${stTarget.avg.toFixed(1)}ms（最小 ${stTarget.min.toFixed(1)} / 最大 ${stTarget.max.toFixed(1)}）`
    );
    L.push(
      `  spawn→就绪:    n=${stReady.n} 平均 ${stReady.avg.toFixed(1)}ms（最小 ${stReady.min.toFixed(1)} / 最大 ${stReady.max.toFixed(1)}）`
    );
    if (stFrame) {
      L.push(
        `  spawn→下一帧:  n=${stFrame.n} 平均 ${stFrame.avg.toFixed(1)}ms（最小 ${stFrame.min.toFixed(1)} / 最大 ${stFrame.max.toFixed(1)}）`
      );
    }
  } else {
    L.push('  冷启动采样失败，无有效数据。');
  }
  const failedCold = coldRuns.filter((r) => !r.ok);
  if (failedCold.length) {
    L.push(`  失败次数: ${failedCold.length}`);
    for (const r of failedCold) L.push(`    run ${r.run}: ${r.errors.join('; ')}`);
  }
  L.push('');

  // ---- 稳态内存 ----
  L.push('[2] 空闲稳态内存（页面就绪后静置 6s，取 10s CPU 窗口起点快照）');
  L.push('-'.repeat(64));
  if (steady && steady.cpu) {
    const mem = steady.cpu.memoryStart;
    const memEnd = steady.cpu.memoryEnd;
    if (mem.host) {
      L.push(`  宿主 ${mem.host.name}.exe  (PID ${mem.host.pid})`);
      L.push(`    WorkingSet:        ${mib(mem.host.wsBytes)} MiB (${mem.host.wsBytes} 字节)`);
      L.push(`    PrivateMemorySize: ${mib(mem.host.privBytes)} MiB (${mem.host.privBytes} 字节)`);
      L.push(`  子进程合计（${mem.children.length} 个）`);
      L.push(`    WorkingSet 总和:        ${mib(mem.childrenWsBytes)} MiB (${mem.childrenWsBytes} 字节)`);
      L.push(`    PrivateMemorySize 总和: ${mib(mem.childrenPrivBytes)} MiB (${mem.childrenPrivBytes} 字节)`);
      L.push('  明细:');
      L.push('    PID   | 名称             | PPID  | WorkingSet(MiB) | Private(MiB) | CPU(s)');
      const allRows = [mem.host, ...mem.children].sort((a, b) => b.wsBytes - a.wsBytes);
      for (const r of allRows) {
        L.push(
          `    ${String(r.pid).padEnd(5)} | ${String(r.name).padEnd(16)} | ${String(r.ppid ?? '').padEnd(5)} | ` +
            `${mib(r.wsBytes).padStart(15)} | ${mib(r.privBytes).padStart(12)} | ${Number(r.cpuSeconds || 0).toFixed(2)}`
        );
      }
      L.push('');
      L.push(`  进程树合计（宿主 + 子进程，${mem.processCount} 个进程）`);
      L.push(`    WorkingSet 总计:  ${mib(mem.totalWsBytes)} MiB (${mem.totalWsBytes} 字节)`);
      L.push(`    Private 总计:     ${mib(mem.totalPrivBytes)} MiB (${mem.totalPrivBytes} 字节)`);
      if (memEnd && memEnd.totalWsBytes != null) {
        L.push(
          `  10s 窗口末快照（参考）: 宿主 WS ${mib(memEnd.host ? memEnd.host.wsBytes : 0)} MiB / ` +
            `子进程 WS 合计 ${mib(memEnd.childrenWsBytes)} MiB / 总计 ${mib(memEnd.totalWsBytes)} MiB`
        );
      }
      L.push(
        `  归属核对: 与本次 UDF 关联的 msedgewebview2 PIDs=${JSON.stringify(steady.cpu.udfPidsInTree)}，` +
          `树外残留=${steady.cpu.udfPidsOutsideTree.length ? JSON.stringify(steady.cpu.udfPidsOutsideTree) : '无'}`
      );
    } else {
      L.push('  未找到宿主进程行，内存数据缺失。');
    }
  } else {
    L.push('  稳态采样失败：' + (steady ? steady.errors.join('; ') : 'no data'));
  }
  L.push('');

  // ---- 空闲 CPU ----
  L.push('[3] 空闲 CPU（约 10s 窗口）');
  L.push('-'.repeat(64));
  if (steady && steady.cpu) {
    const c = steady.cpu;
    L.push(`  采样窗口: ${c.wallSeconds.toFixed(3)} s（PowerShell Stopwatch t0=${c.t0.toFixed(3)}s → t1=${c.t1.toFixed(3)}s）`);
    L.push(`  宿主 CPU 增量:   ${c.hostDeltaCpuSeconds.toFixed(3)} s → 单核 ${pct(c.hostSingleCorePercent)}`);
    L.push(`  子进程 CPU 增量: ${c.childrenDeltaCpuSeconds.toFixed(3)} s → 单核 ${pct(c.childrenSingleCorePercent)}`);
    L.push(`  合计 CPU 增量:   ${c.totalDeltaCpuSeconds.toFixed(3)} s → 单核 ${pct(c.totalSingleCorePercent)}`);
    L.push('  每进程明细:');
    L.push('    PID   | 名称             | CPU t0(s) | CPU t1(s) | 增量(s) | 单核%   | 备注');
    for (const r of c.perPid) {
      const p = c.wallSeconds > 0 && r.deltaCpuSeconds != null ? ((r.deltaCpuSeconds / c.wallSeconds) * 100).toFixed(2) + '%' : 'n/a';
      L.push(
        `    ${String(r.pid).padEnd(5)} | ${String(r.name).padEnd(16)} | ` +
          `${String(r.cpu0 == null ? 'n/a' : r.cpu0.toFixed(2)).padStart(9)} | ` +
          `${String(r.cpu1 == null ? 'n/a' : r.cpu1.toFixed(2)).padStart(9)} | ` +
          `${String(r.deltaCpuSeconds == null ? 'n/a' : r.deltaCpuSeconds.toFixed(3)).padStart(7)} | ` +
          `${p.padStart(7)} | ${r.note || ''}`
      );
    }
  } else {
    L.push('  CPU 采样失败。');
  }
  L.push('');

  // ---- FPS ----
  L.push('[4] 页面渲染帧率（约 3s，CDP Runtime.evaluate）');
  L.push('-'.repeat(64));
  if (steady && steady.fps) {
    L.push(`  帧数: ${steady.fps.frames} 帧 / ${steady.fps.elapsedMs.toFixed(1)} ms → ${steady.fps.fps.toFixed(2)} fps` +
      (steady.fps.mode === 'render' ? `（实际渲染帧；同期 rAF 回调 ${steady.fps.rafCallbacks} 次）` : '（rAF 回调口径）'));
    L.push(
      `  页面可见性: ${steady.pageInfo ? steady.pageInfo.visibility : 'n/a'}；视口: ${
        steady.pageInfo ? steady.pageInfo.viewport.join('x') + ' CSS px @ DPR ' + steady.pageInfo.devicePixelRatio : 'n/a'
      }；canvas: ${steady.pageInfo && steady.pageInfo.canvasSize ? steady.pageInfo.canvasSize.join('x') : 'n/a'}`
    );
  } else {
    L.push('  FPS 采样失败：' + (steady ? steady.errors.join('; ') : 'no data'));
  }
  L.push('');

  L.push('[5] 页面 / 运行环境信息');
  L.push('-'.repeat(64));
  if (steady && steady.pageInfo && !steady.pageInfo.error) {
    const p = steady.pageInfo;
    L.push(`  URL: ${p.href}`);
    L.push(`  标题: ${p.title}`);
    L.push(`  WebGL: ${p.glVersion}（${p.glRenderer}）`);
    const phys = [Math.round(p.screen[0] * p.devicePixelRatio), Math.round(p.screen[1] * p.devicePixelRatio)];
    L.push(
      `  屏幕: CSS ${p.screen.join('x')} @ DPR ${p.devicePixelRatio} → 物理约 ${phys.join('x')}；可用区 CSS ${p.screenAvailable.join('x')}`
    );
    L.push(`  逻辑核心数: ${p.hardwareConcurrency}；Visibility: ${p.visibility}`);
    L.push(`  Preload 环境对象存在: ${p.preloadApplied}`);
  } else {
    L.push('  页面信息不可用。');
  }
  L.push('');

  // ---- 体积 ----
  L.push('[6] 发行产物大小');
  L.push('-'.repeat(64));
  L.push(`  dist 总大小:          ${appStats.bytes} 字节（${mib(appStats.bytes)} MiB）` + (distStats.files !== appStats.files ? `；dist 下共 ${distStats.files} 个文件 / ${distStats.bytes} 字节` : ''));
  L.push(`  dist\\秘境星仪 目录:   ${appStats.files} 个文件，${appStats.bytes} 字节（${mib(appStats.bytes)} MiB）`);
  L.push(`  宿主 exe:             ${exeStat.size} 字节（${mib(exeStat.size)} MiB）`);
  L.push('  注: 基线核对——2.3.0 黑曜鎏金（含黑曜鎏金原生系统光标 cursors 资源 + CursorManager、全屏应用检测、暗角与指针 API 视觉增强 + v2.3.0 自动更新 UpdateManager）应为 30 文件 2,692,589 字节，exe 516,096 字节。');
  L.push('');

  // ---- 旧 Electron 对比 ----
  L.push('[7] 旧 Electron 版本对比（release\\win-unpacked，可选）');
  L.push('-'.repeat(64));
  if (!oldRun || !oldRun.available) {
    L.push('  旧 Electron 版未在本机保留可运行产物，无实测对比');
  } else if (!oldRun.ok) {
    L.push(`  产物存在（${oldRun.exe}），但本次无法运行，未取得实测数据。`);
    L.push(`  原因: ${oldRun.errors.join('; ') || 'unknown'}`);
    if (oldRun.spawnToTargetMs != null) L.push(`  已完成: spawn→target ${oldRun.spawnToTargetMs.toFixed(1)}ms`);
    if (oldRun.stderrTail) L.push(`  stderr 尾部: ${oldRun.stderrTail.replace(/\r?\n/g, ' | ').slice(0, 500)}`);
  } else {
    L.push('  旧 Electron 版（release\\win-unpacked\\秘境星仪.exe，原 Electron 打包产物）实测对比');
    L.push(`  冷启动 spawn→target: ${oldRun.spawnToTargetMs != null ? oldRun.spawnToTargetMs.toFixed(1) + ' ms' : 'n/a'}`);
    L.push(`  冷启动 spawn→canvas/WebGL 就绪: ${oldRun.spawnToReadyMs != null ? oldRun.spawnToReadyMs.toFixed(1) + ' ms' : 'n/a'}`);
    if (oldRun.cpu) {
      const mem = oldRun.cpu.memoryStart;
      const memEnd = oldRun.cpu.memoryEnd;
      if (mem.host) {
        L.push(`  空闲内存（静置 6s 后）:`);
        L.push(`    宿主 ${mem.host.name}.exe: WS ${mib(mem.host.wsBytes)} MiB / Private ${mib(mem.host.privBytes)} MiB`);
        L.push(
          `    子进程合计（${mem.children.length} 个）: WS ${mib(mem.childrenWsBytes)} MiB / Private ${mib(mem.childrenPrivBytes)} MiB`
        );
        L.push(`    进程树总计（${mem.processCount} 个进程）: WS ${mib(mem.totalWsBytes)} MiB / Private ${mib(mem.totalPrivBytes)} MiB`);
        if (memEnd) {
          L.push(`    10s 窗口末参考: WS 总计 ${mib(memEnd.totalWsBytes)} MiB / Private 总计 ${mib(memEnd.totalPrivBytes)} MiB`);
        }
      }
      L.push(`  空闲 CPU（${oldRun.cpu.wallSeconds.toFixed(3)} s 窗口）: 合计 ${oldRun.cpu.totalDeltaCpuSeconds.toFixed(3)} s → 单核 ${pct(oldRun.cpu.totalSingleCorePercent)}`);
      L.push(`    （宿主 ${pct(oldRun.cpu.hostSingleCorePercent)} / 子进程 ${pct(oldRun.cpu.childrenSingleCorePercent)}）`);
    }
    if (oldRun.fps) L.push(`  rAF 帧率: ${oldRun.fps.frames} 帧 / ${oldRun.fps.elapsedMs.toFixed(1)} ms → ${oldRun.fps.fps.toFixed(2)} fps`);
    if (oldRun.pageInfo && !oldRun.pageInfo.error) {
      L.push(`  页面: ${oldRun.pageInfo.href}；WebGL: ${oldRun.pageInfo.glVersion}`);
    }
  }
  L.push('');

  // ---- 清理 ----
  L.push('[8] 清理确认');
  L.push('-'.repeat(64));
  const allCleanups = [];
  coldRuns.forEach((r) => r.cleanup && allCleanups.push({ label: `冷启动 run ${r.run} (PID ${r.cleanup.pid})`, c: r.cleanup }));
  if (steady && steady.cleanup) allCleanups.push({ label: `稳态采样 (PID ${steady.cleanup.pid})`, c: steady.cleanup });
  if (oldRun && oldRun.cleanup) allCleanups.push({ label: `旧 Electron 对比 (PID ${oldRun.cleanup.pid})`, c: oldRun.cleanup });
  for (const { label, c } of allCleanups) {
    const cr = c.cursorRestore || null;
    const crText = !cr
      ? 'cursorRestore=n/a'
      : cr.skipped
        ? 'cursorRestore=skipped(旧 Electron 不支持)'
        : `cursorRestore=${cr.ok ? 'OK' : 'FAIL'}(exit=${cr.exit}, ${Math.round(cr.durationMs || 0)}ms)`;
    L.push(
      `  ${label}: taskkill exit=${c.taskkillExit}, 进程已退出=${c.childExited}, ` +
        `秘境星仪残留=${c.hostResidual.length}, UDF WebView2 残留=${c.webviewResidual.length}, ` +
        `${crText} → ${c.ok ? 'OK' : 'FAIL'}`
    );
    if (!c.ok) {
      if (c.hostResidual.length) L.push(`    残留宿主: ${JSON.stringify(c.hostResidual)}`);
      if (c.webviewResidual.length) L.push(`    残留 WebView2: ${JSON.stringify(c.webviewResidual)}`);
    }
  }
  if (!allCleanups.length) L.push('  无清理记录。');
  if (finalCursorRestore) {
    L.push(
      `  最终兜底恢复系统光标（exe --restore-cursors）: exit=${finalCursorRestore.exit}, ` +
        `${Math.round(finalCursorRestore.durationMs || 0)}ms → ${finalCursorRestore.ok ? 'OK' : 'FAIL'}` +
        (finalCursorRestore.error ? `（${finalCursorRestore.error}）` : '')
    );
  }
  L.push('');
  L.push('备注:');
  L.push('  - 未执行 MSI 安装/卸载；未下载或安装任何组件；所有测量均针对本机现有 dist 产物直接运行。');
  if (hostLog && hostLog.lines && hostLog.lines.length) {
    const errLines = hostLog.lines.filter((l) => /\[(WARN|ERROR)\]/.test(l));
    L.push(`  - 采样结束时 host.log 尾部 ${hostLog.lines.length} 行中 WARN/ERROR 共 ${errLines.length} 行。`);
  }
  L.push('  - 注：这里的“空闲”指无用户操作、无鼠标/键盘输入且页面可见；动态壁纸的 Three.js 渲染循环会持续渲染，');
  L.push('    因此 CPU 反映的是持续渲染开销，并非 0%；数值为整机当前负载下的相对值，其他后台进程可能带来小幅波动。');
  L.push('  - 注：内存为工作集/私有字节口径，WorkingSet 含共享内存；WebView2/Electron 均为多进程架构，进程间有共享页，');
  L.push('    进程树求和会高于实际物理内存增量，仅用于同口径对比。');
  L.push('  - 注：旧 Electron 对比使用 release\\win-unpacked 现存 Electron 打包产物（app://local 加载，启动参数 --remote-debugging-port），');
  L.push('    其“就绪”仅判定 canvas 尺寸>0 且 WebGL VERSION 非空，未要求 #control-panel。');
  L.push('');

  return L.join('\r\n');
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error('PERF_FAILED:', e && e.message ? e.message : e);
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(args.exe)) {
    console.error('PERF_FAILED: exe 不存在: ' + args.exe);
    process.exitCode = 1;
    return;
  }

  // 启动前检查：不干扰已在运行的宿主
  const pre = getResiduals();
  if (pre.hosts.length > 0 || pre.webviews.length > 0) {
    console.error(
      'PERF_FAILED: 检测到已有「秘境星仪」宿主或本次 UDF 关联的 msedgewebview2 在运行：' +
        JSON.stringify({ hosts: pre.hosts, webviews: pre.webviews.map((w) => w.pid) }) +
        '；请先退出后重试（本脚本不会结束其他进程）。'
    );
    process.exitCode = 1;
    return;
  }

  const startedAt = new Date().toISOString();
  const coldRuns = [];
  for (let i = 1; i <= args.runs; i++) {
    process.stderr.write(`[perf] 冷启动采样 ${i}/${args.runs} ...\n`);
    const r = await coldStartRun({ exe: args.exe, port: args.port, runIndex: i });
    coldRuns.push(r);
    await sleep(1500);
  }

  process.stderr.write('[perf] 稳态采样（内存 / 10s CPU / 3s rAF）...\n');
  const steady = await steadyStateRun({ exe: args.exe, port: args.port });
  await sleep(1500);

  process.stderr.write('[perf] 旧 Electron 产物对比（若可用）...\n');
  const oldRun = await oldElectronRun({ port: args.port });
  await sleep(500);

  // 全部采样与清理完成后，再执行一次 --restore-cursors 兜底恢复系统光标
  const finalCursorRestore = smoke.restoreSystemCursors(args.exe);

  const distStats = dirStats(DIST_DIR);
  const appStats = dirStats(DIST_APP_DIR);
  let exeStat = { size: 0 };
  try {
    exeStat = fs.statSync(args.exe);
  } catch {
    /* ignore */
  }

  const hostLog = readHostLogTail(40);
  const envInfo = {
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    node: process.version,
    cpus: os.cpus().length,
    screen:
      steady && steady.pageInfo && steady.pageInfo.screen
        ? `CSS ${steady.pageInfo.screen.join('x')} @ DPR ${steady.pageInfo.devicePixelRatio} → 物理约 ${Math.round(
            steady.pageInfo.screen[0] * steady.pageInfo.devicePixelRatio
          )}x${Math.round(steady.pageInfo.screen[1] * steady.pageInfo.devicePixelRatio)}（CSS 视口 ${steady.pageInfo.viewport.join('x')}，canvas ${steady.pageInfo.canvasSize ? steady.pageInfo.canvasSize.join('x') : 'n/a'}）`
        : null,
    dpiNote: null,
    webView2:
      (steady && steady.webView2VersionFromUA) ||
      (hostLog.lines.find((l) => /WebView2 Runtime version=/.test(l)) || '').replace(/^.*WebView2 Runtime version=/, '') ||
      'n/a',
  };

  const finishedAt = new Date().toISOString();
  const text = formatReport({
    args,
    startedAt,
    finishedAt,
    coldRuns,
    steady,
    distStats,
    appStats,
    exeStat,
    oldRun,
    hostLog,
    envInfo,
    finalCursorRestore,
  });

  fs.mkdirSync(path.dirname(PERF_OUT), { recursive: true });
  fs.writeFileSync(PERF_OUT, '\uFEFF' + text, 'utf8');

  // 控制台输出结构化摘要
  const okRuns = coldRuns.filter((r) => r.ok);
  const summary = {
    ok: okRuns.length > 0 && !!(steady && steady.ok),
    exe: args.exe,
    port: args.port,
    startedAt,
    finishedAt,
    reportFile: PERF_OUT,
    coldStart: {
      runs: coldRuns.map((r) => ({
        run: r.run,
        ok: r.ok,
        spawnToTargetMs: r.spawnToTargetMs,
        spawnToReadyMs: r.spawnToReadyMs,
        spawnToNextFrameMs: r.spawnToNextFrameMs,
        errors: r.errors,
        cleanupOk: !!(r.cleanup && r.cleanup.ok),
      })),
      readyStats: okRuns.length ? stats(okRuns.map((r) => r.spawnToReadyMs)) : null,
    },
    steadyState: steady
      ? {
          ok: steady.ok,
          errors: steady.errors,
          memoryStart: steady.cpu ? steady.cpu.memoryStart : null,
          memoryEnd: steady.cpu ? steady.cpu.memoryEnd : null,
          cpu: steady.cpu
            ? {
                wallSeconds: steady.cpu.wallSeconds,
                totalDeltaCpuSeconds: steady.cpu.totalDeltaCpuSeconds,
                totalSingleCorePercent: steady.cpu.totalSingleCorePercent,
                hostSingleCorePercent: steady.cpu.hostSingleCorePercent,
                childrenSingleCorePercent: steady.cpu.childrenSingleCorePercent,
              }
            : null,
          fps: steady.fps,
          cleanupOk: !!(steady.cleanup && steady.cleanup.ok),
        }
      : null,
    oldElectron: oldRun
      ? {
          available: oldRun.available,
          ok: !!oldRun.ok,
          note: oldRun.note || null,
          errors: oldRun.errors || [],
          spawnToTargetMs: oldRun.spawnToTargetMs ?? null,
          spawnToReadyMs: oldRun.spawnToReadyMs ?? null,
          memoryStart: oldRun.cpu ? oldRun.cpu.memoryStart : null,
          cpu: oldRun.cpu
            ? {
                wallSeconds: oldRun.cpu.wallSeconds,
                totalSingleCorePercent: oldRun.cpu.totalSingleCorePercent,
              }
            : null,
          fps: oldRun.fps || null,
          cleanupOk: oldRun.cleanup ? !!oldRun.cleanup.ok : null,
        }
      : null,
    finalCursorRestore,
    dist: { total: distStats, appDir: appStats, exeBytes: exeStat.size },
  };
  if (finalCursorRestore && !finalCursorRestore.ok) {
    summary.ok = false;
  }
  console.log(JSON.stringify(summary, null, 2));
  console.log(summary.ok ? 'PERF_OK' : 'PERF_FAILED');
  process.exitCode = summary.ok ? 0 : 1;
}

if (require.main === module) {
  main().catch((e) => {
    console.error('PERF_FAILED:', (e && e.stack) || e);
    process.exitCode = 1;
  });
}

module.exports = { main };
