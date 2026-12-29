#!/usr/bin/env node
// 秘境星仪 — 自动更新离线 mock 端到端测试（v2.3.0）
//
// 用法：
//   node scripts/smoke-update.js [--exe <path>] [--port <cdpPort>] [--keep-tmp] [--help]
//   默认 exe：dist\秘境星仪\秘境星仪.exe；默认 CDP 端口 9344。
//   成功输出 UPDATE_SMOKE_OK（退出码 0）；失败输出 UPDATE_SMOKE_FAILED（退出码 1），并在 stdout 输出精简 JSON 报告。
//
// 子用例（按设计文档 10.3）：
//   A  --check-update CLI（mock，不启动 UI）：版本/资产/SUMS/URL 白名单/限流/5xx 重试/404/tag 规则。
//   B  in-host mock 端到端（CDP）：启动→下载→校验→ready→DOM→notes/primary 拦截→设置持久化→周期调度→
//      autoInstall 自动安装拦截→SHA 失败拒绝与重试（含合法回环重定向）→SUMS 缺失→恶意重定向→资产缺失→
//      旧包清理→日志守卫。
//   C  非回环/恶意 MIJING_UPDATE_API 拒绝（CLI 零外联）。
//
// 离线安全保证：
//   - mock HTTP 服务器只监听 127.0.0.1:0；所有 MIJING_UPDATE_API 均指向它（子用例 C 的拒绝用例除外，
//     且 C/B 只有在 A0 证明 CLI 确实把请求发到了回环 mock（mockHonored=true）后才执行，否则跳过并标记 skipped）。
//   - 临时目录 os.tmpdir()/mijing-update-smoke-<pid> 作为 MIJING_UPDATE_DIR，结束时递归清理（--keep-tmp 保留）。
//   - 不要与 scripts/smoke.js / scripts/perf.js 并发执行（宿主单实例 Mutex），也不要与它们共用同一 Windows 用户会话的 webview 用户数据目录。
//   - 测试期间所有请求都走 127.0.0.1 mock；日志守卫断言本轮 host.log 增量中不出现 github.com / api.github.com / githubusercontent.com。
//
// 动态版本：
//   - 当前版本从 native/Program.cs 的 APP_VERSION 读取，并与 A0 中 --check-update 输出的 currentVersion 交叉核对；
//   - mock 的"更高版本"用 semver 动态构造（bumpMinor/bumpPatch），不硬编码 2.3.0/2.4.0；
//   - 设计 10.3 的 v2.10.0 语义比较用例在动态当前版本下仍用 "2.10.0"（若当前版本 >= 2.10.0，则改用 <major>.<minor+1>.10 以保持"更高版本"语义并在结果中记录）。
//
// 依赖的宿主/页面实现假设（与设计一致，若实现变更需同步调整）：
//   - host.log 标签与文案见设计 8.2：
//     `[update] mock mode ... installBlocked=true`、`[update] check ok state=available`、`[update] verified`、
//     `[update] ready`、`[update] install blocked (mock mode)`、`[update] open notes skipped (mock mode)`、
//     `[update] auto-install requested`、`[update] sha256 mismatch`、`[update] sha entry missing`、
//     `[update] url rejected host=evil.example`、`[update] asset missing`、`[update] disabled (MIJING_TEST_NO_UPDATE=1)`。
//   - 页面 DOM id 与文案见设计 7.3（app/index.html）：#update-section / #update-title / #update-sub /
//     #btn-update-primary / #btn-update-notes / #update-progress-fill；标题「更新 vX 已就绪」「更新 vX 失败」「发现新版本 vX」，
//     主按钮「立即更新」「重试」「下载中…」，notes 按钮文本「查看」。
//   - 页面在宿主模式下读 window.__MJ_HOST__.update 进行初始化，并监听 mj-update-status 事件。
//   - 宿主在页面加载后能补发当前 updateStatus 快照（否则页面可能捕获不到早已完成的 ready 状态）。
//   - 设置文件 <MIJING_UPDATE_DIR>/update-setting.txt 为无 BOM、LF 换行的 key=value 文本（autoCheck=0/1、autoInstall=0/1）。
//   - 宿主 --check-update 失败输出中 state 若存在应为 "error"；error 字段可能为空串，只做类型检查不要求非空。
//   - 设计 8.1 关于 sha_mismatch "若已有 version 且非用户点击则回到 up_to_date" 与 10.3 的 checkUpdate 触发期望 error 存在张力，
//     本脚本按 10.3（用户触发 checkUpdate 时期望 state=error、errorCode=sha_mismatch）断言。
//   - in-host 的 size_mismatch 未纳入 gating 用例（设计 5.3 对资产 size > 64MB 应归 asset_missing 还是 size_mismatch 有歧义）。
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const smoke = require('./smoke.js');

const REPO_ROOT = smoke.ROOT;
const DEFAULT_EXE = smoke.DEFAULT_EXE;
const DEFAULT_CDP_PORT = 9344;

const API_PATH = '/repos/ZTxxxx42/mijing-xingyi/releases/latest';
const SUMS_PATH = '/assets/SHA256SUMS.txt';
const RELEASES_URL_PREFIX = 'https://github.com/ZTxxxx42/mijing-xingyi/releases/';

const STARTUP_DELAY_MS = 1200;
const INTERVAL_MS = 2500;
const RETRY_DELAY_MS = 50;
const CLI_TIMEOUT_MS = 21000;
const CLI_MAX_DURATION_MS = 20000;
const MSI_CHUNK_SIZE = 128;

const TMP_ROOT = path.join(os.tmpdir(), 'mijing-update-smoke-' + process.pid);
const UPDATES_DIR = path.join(TMP_ROOT, 'updates');
const SETTING_FILE = path.join(TMP_ROOT, 'update-setting.txt');

const sleep = smoke.sleep;
const nowMs = smoke.nowMs;

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function unique(arr) {
  return Array.from(new Set(arr || []));
}

function normalizeWhitespace(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}

function parseSemver(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return NaN;
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return 0;
}

function bumpMinor(version, n) {
  const p = parseSemver(version);
  if (!p) return null;
  return `${p.major}.${p.minor + (n || 1)}.0`;
}

function bumpPatch(version, n) {
  const p = parseSemver(version);
  if (!p) return null;
  return `${p.major}.${p.minor}.${p.patch + (n || 1)}`;
}

function lowerSemver(version) {
  const p = parseSemver(version);
  if (!p) return null;
  if (p.minor > 0) return `${p.major}.${p.minor - 1}.${p.patch}`;
  if (p.patch > 0) return `${p.major}.0.${p.patch - 1}`;
  return null; // 0.0.0 无更低版本
}

function strictLowerSemver(version) {
  const lower = lowerSemver(version);
  if (lower) return lower;
  const p = parseSemver(version);
  if (!p) return null;
  // 0.0.0 回退：使用 0.0.1 作为"低版本"探针，仅验证不降级语义（实际版本一般 >= 2.0.0）
  return '0.0.1';
}

function readSourceAppVersion() {
  try {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'native', 'Program.cs'), 'utf8');
    const m = /APP_VERSION\s*=\s*"([^"]+)"/.exec(src);
    return m ? m[1] : null;
  } catch (_e) {
    return null;
  }
}

// 生成确定性的伪 MSI 字节（8KB，前部为可读标记），用于流式下载与 SHA256 校验。
function buildFakeMsi(seed) {
  const header = Buffer.from(`MZ fake msi for mijing-update-smoke ${seed}\n`, 'utf8');
  const size = 8192;
  const out = Buffer.alloc(size);
  header.copy(out, 0);
  let x = (0x12345678 ^ Math.imul(seed.length + 1, 2654435761)) >>> 0;
  for (let i = header.length; i < size; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    out[i] = (x >>> 16) & 0xff;
  }
  return out;
}

function makeSumsText(version, msiHash, opts) {
  const o = opts || {};
  const lines = [];
  if (!o.omitSetup) lines.push(`${'1'.repeat(64)}  MijingXingyi-Setup.exe`);
  if (!o.omitMsi) lines.push(`${String(msiHash || '').toLowerCase()}  MijingXingyi-${version}-x64.msi`);
  if (o.extraLines && o.extraLines.length) lines.push.apply(lines, o.extraLines);
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 场景状态与 mock 服务器
// ---------------------------------------------------------------------------

const scenario = {
  baseUrl: '',
  port: 0,
  releaseVersion: null,
  release: null,
  apiStatus: 0,
  apiHeaders: null,
  sums: '',
  msiBytes: Buffer.alloc(0),
  msiChunkSize: MSI_CHUNK_SIZE,
  msiChunkDelayMs: 0,
  redirectSelfTarget: null,
  redirectEvilLocation: 'https://evil.example/malicious.msi',
  requests: [],
  allRequests: [],
};

function resetScenario() {
  scenario.releaseVersion = null;
  scenario.release = null;
  scenario.apiStatus = 0;
  scenario.apiHeaders = null;
  scenario.sums = '';
  scenario.msiBytes = Buffer.alloc(0);
  scenario.msiChunkSize = MSI_CHUNK_SIZE;
  scenario.msiChunkDelayMs = 0;
  scenario.redirectSelfTarget = null;
  scenario.redirectEvilLocation = 'https://evil.example/malicious.msi';
  scenario.requests.length = 0;
}

function makeRelease(version, opts) {
  const o = opts || {};
  const tag = o.tag !== undefined ? o.tag : `v${version}`;
  const msiName = `MijingXingyi-${version}-x64.msi`;
  const assets = o.assets !== undefined ? o.assets : [
    {
      name: o.msiName || msiName,
      browser_download_url: o.msiUrl || `${scenario.baseUrl}/assets/${msiName}`,
      size: scenario.msiBytes.length,
    },
    {
      name: 'SHA256SUMS.txt',
      browser_download_url: o.sumsUrl || `${scenario.baseUrl}${SUMS_PATH}`,
      size: Buffer.byteLength(String(scenario.sums || ''), 'utf8'),
    },
  ];
  return {
    tag_name: tag,
    name: `秘境星仪 ${tag}`,
    draft: false,
    prerelease: o.prerelease === true,
    html_url: o.htmlUrl || `${RELEASES_URL_PREFIX}tag/${tag}`,
    assets,
  };
}

// 重置场景并布置一个可用更新（默认资产名 x64 MSI + SHA256SUMS.txt，内容与 SUMS 哈希正确）。
function setupAvailableScenario(version, opts) {
  const o = opts || {};
  resetScenario();
  scenario.releaseVersion = version;
  scenario.msiBytes = o.msiBytes || buildFakeMsi('release-' + version);
  scenario.msiChunkDelayMs = o.chunkDelayMs !== undefined ? o.chunkDelayMs : 20;
  scenario.msiChunkSize = o.chunkSize !== undefined ? o.chunkSize : MSI_CHUNK_SIZE;
  scenario.sums = o.sums !== undefined ? o.sums : makeSumsText(version, sha256Hex(scenario.msiBytes));
  scenario.redirectSelfTarget = o.redirectSelfTarget || null;
  scenario.release = makeRelease(version, o);
  return {
    version,
    bytes: scenario.msiBytes,
    hash: sha256Hex(scenario.msiBytes),
    msiName: `MijingXingyi-${version}-x64.msi`,
  };
}

function setupApiStatus(version, status, headers) {
  resetScenario();
  scenario.releaseVersion = version;
  scenario.apiStatus = status;
  scenario.apiHeaders = headers || null;
  scenario.sums = '';
  scenario.release = null;
}

function recordRequest(req, reqPath) {
  const entry = {
    method: req.method,
    path: reqPath,
    host: req.headers.host || '',
    at: nowMs(),
  };
  scenario.requests.push(entry);
  scenario.allRequests.push(entry);
  return entry;
}

function sendJson(res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  }, extraHeaders || {}));
  res.end(body);
}

function sendText(res, status, text) {
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendRedirect(res, location) {
  res.writeHead(302, { Location: location, 'Content-Length': '0', 'Cache-Control': 'no-store' });
  res.end();
}

function serveMsi(req, res) {
  const bytes = scenario.msiBytes;
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(bytes.length),
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'none',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const chunkSize = Math.max(1, scenario.msiChunkSize || MSI_CHUNK_SIZE);
  const delayMs = Math.max(0, scenario.msiChunkDelayMs || 0);
  let offset = 0;
  let stopped = false;
  const stop = () => { stopped = true; };
  // 注意：Node >= 16 的 req 'close' 在请求体读完后即触发（GET 无体时几乎立刻触发），
  // 不能用于判断客户端断开；用 req 'aborted' + res 'close'。
  req.on('aborted', stop);
  req.on('error', stop);
  res.on('close', stop);
  res.on('error', stop);
  const pump = () => {
    if (stopped || res.writableEnded) return;
    if (offset >= bytes.length) {
      res.end();
      return;
    }
    const end = Math.min(offset + chunkSize, bytes.length);
    const chunk = bytes.subarray(offset, end);
    offset = end;
    const ok = res.write(chunk);
    if (delayMs > 0) {
      setTimeout(pump, delayMs);
    } else if (ok) {
      setImmediate(pump);
    } else {
      res.once('drain', pump);
    }
  };
  if (delayMs > 0) setTimeout(pump, delayMs);
  else setImmediate(pump);
}

function handleMockRequest(req, res) {
  const rawUrl = req.url || '/';
  let pathname = rawUrl.split('?')[0];
  try { pathname = decodeURIComponent(pathname); } catch (_e) { /* keep raw */ }
  recordRequest(req, pathname);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { message: 'method not allowed' });
    return;
  }

  if (pathname === API_PATH) {
    if (scenario.apiStatus) {
      const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, scenario.apiHeaders || {});
      const body = Buffer.from(JSON.stringify({ message: 'mock api error', status: scenario.apiStatus }), 'utf8');
      headers['Content-Length'] = String(body.length);
      res.writeHead(scenario.apiStatus, headers);
      res.end(body);
      return;
    }
    if (!scenario.release) {
      sendJson(res, 404, { message: 'Not Found' });
      return;
    }
    sendJson(res, 200, scenario.release);
    return;
  }

  if (pathname === SUMS_PATH) {
    if (scenario.sums === null || scenario.sums === undefined) {
      sendJson(res, 404, { message: 'Not Found' });
      return;
    }
    const body = Buffer.from(String(scenario.sums), 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  if (pathname === '/assets/redirect-evil') {
    sendRedirect(res, scenario.redirectEvilLocation);
    return;
  }

  if (pathname === '/assets/redirect-self') {
    if (!scenario.redirectSelfTarget) {
      sendJson(res, 404, { message: 'Not Found' });
      return;
    }
    sendRedirect(res, scenario.redirectSelfTarget);
    return;
  }

  if (/^\/assets\/MijingXingyi-[^/]+-x64\.msi$/.test(pathname)) {
    serveMsi(req, res);
    return;
  }

  sendJson(res, 404, { message: 'Not Found' });
}

let mockServer = null;

function startMockServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handleMockRequest);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || addr.address !== '127.0.0.1' || !addr.port) {
        try { server.close(); } catch (_e) { /* ignore */ }
        reject(new Error('mock 服务器未绑定到 127.0.0.1：' + JSON.stringify(addr)));
        return;
      }
      mockServer = server;
      scenario.port = addr.port;
      scenario.baseUrl = `http://127.0.0.1:${addr.port}`;
      scenario.redirectEvilLocation = 'https://evil.example/malicious.msi';
      resolve(addr.port);
    });
  });
}

function stopMockServer() {
  return new Promise((resolve) => {
    const server = mockServer;
    mockServer = null;
    if (!server) { resolve(); return; }
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const timer = setTimeout(finish, 1500);
    if (typeof timer.unref === 'function') timer.unref();
    try { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); } catch (_e) { /* ignore */ }
    try { server.close(() => { clearTimeout(timer); finish(); }); } catch (_e) { clearTimeout(timer); finish(); }
  });
}

// 记录真实用户目录（%LOCALAPPDATA%\MijingXingyi）在测试前后的快照，确保 mock 隔离期间未被改写。
function snapshotRealDir() {
  const base = process.env.LOCALAPPDATA;
  if (!base) return { skipped: true };
  const root = path.join(base, 'MijingXingyi');
  const statOf = (p) => {
    try {
      const st = fs.statSync(p);
      return { exists: true, size: st.size, mtimeMs: Math.round(st.mtimeMs) };
    } catch (_e) {
      return { exists: false };
    }
  };
  let updatesEntries = null;
  try { updatesEntries = fs.readdirSync(path.join(root, 'updates')).sort(); } catch (_e) { updatesEntries = null; }
  let rootEntries = null;
  try { rootEntries = fs.readdirSync(root).sort(); } catch (_e) { rootEntries = null; }
  return {
    setting: statOf(path.join(root, 'update-setting.txt')),
    installLog: statOf(path.join(root, 'updates', 'install.log')),
    updatesEntries,
    rootEntries,
  };
}

// ---------------------------------------------------------------------------
// CLI 子用例（A / C）辅助
// ---------------------------------------------------------------------------

// 大小写不敏感地复制 process.env 并删除 MIJING_TEST_NO_UPDATE，避免继承禁用标志。
function copyEnvWithoutUpdateTestFlags(baseEnv) {
  const out = {};
  for (const k of Object.keys(baseEnv || {})) {
    if (/^mijing_test_no_update$/i.test(k)) continue;
    out[k] = baseEnv[k];
  }
  return out;
}

function buildCliEnv(overrides) {
  const env = copyEnvWithoutUpdateTestFlags(process.env);
  env.MIJING_TEST_NO_SYSTEM_CURSOR = '1';
  env.MIJING_UPDATE_API = scenario.baseUrl;
  env.MIJING_UPDATE_DIR = TMP_ROOT;
  env.MIJING_UPDATE_STARTUP_DELAY_MS = '60000';
  env.MIJING_UPDATE_INTERVAL_MS = '60000';
  env.MIJING_UPDATE_RETRY_DELAY_MS = String(RETRY_DELAY_MS);
  if (overrides) {
    for (const k of Object.keys(overrides)) {
      if (overrides[k] === undefined || overrides[k] === null) delete env[k];
      else env[k] = String(overrides[k]);
    }
  }
  return env;
}

function parseCliResult(stdoutRaw, extra) {
  const cleaned = String(stdoutRaw || '').replace(/^\uFEFF/, '').trim();
  const lines = cleaned.length ? cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  const res = Object.assign({
    stdoutRaw: cleaned,
    stdoutLines: lines,
    singleLineJson: false,
    json: null,
    jsonParseError: null,
  }, extra || {});
  if (lines.length === 1) {
    try {
      res.json = JSON.parse(lines[0]);
      res.singleLineJson = true;
      return res;
    } catch (e) {
      res.jsonParseError = 'line1: ' + String((e && e.message) || e);
    }
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      res.json = JSON.parse(lines[i]);
      res.jsonLineIndex = i;
      res.jsonParseError = null;
      return res;
    } catch (_e) { /* try previous line */ }
  }
  if (!res.jsonParseError) res.jsonParseError = 'no json line found';
  return res;
}

// 注意：必须异步 spawn。若用 spawnSync 会阻塞本进程事件循环，同进程内的回环 mock HTTP 服务器
// 将无法响应 CLI 子进程的请求，导致 CLI 等到超时。
function runCliProbe(exe, args, envOverrides) {
  const env = buildCliEnv(envOverrides);
  const startedAt = nowMs();
  const MAX_BUF = 2 * 1024 * 1024;
  return new Promise((resolve) => {
    let child;
    let settled = false;
    let timedOut = false;
    let spawnError = null;
    let outBuf = Buffer.alloc(0);
    let errBuf = Buffer.alloc(0);
    let timer = null;
    const finish = (code, signal) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      const durationMs = nowMs() - startedAt;
      resolve(parseCliResult(outBuf.toString('utf8'), {
        exit: typeof code === 'number' ? code : null,
        signal: signal || null,
        spawnError,
        timedOut,
        stderr: smoke.truncate(errBuf.toString('utf8').trim(), 600),
        durationMs,
      }));
    };
    try {
      child = spawn(exe, args, {
        cwd: path.dirname(exe),
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      spawnError = String((e && e.message) || e);
      finish(null, null);
      return;
    }
    timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch (_e) { /* ignore */ }
      // 若 kill 后仍未触发 close，兜底结算
      setTimeout(() => finish(null, null), 2000);
    }, CLI_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => {
      if (outBuf.length + chunk.length <= MAX_BUF) outBuf = Buffer.concat([outBuf, chunk]);
    });
    child.stderr.on('data', (chunk) => {
      if (errBuf.length + chunk.length <= MAX_BUF) errBuf = Buffer.concat([errBuf, chunk]);
    });
    child.on('error', (e) => {
      spawnError = String((e && e.message) || e);
      finish(null, null);
    });
    child.on('close', (code, signal) => finish(code, signal));
  });
}

function pickCliFields(json) {
  const j = json || {};
  const out = {};
  for (const k of ['ok', 'state', 'currentVersion', 'version', 'tag', 'asset', 'notesUrl', 'errorCode', 'error', 'sha256', 'sumsOk']) {
    if (j[k] !== undefined) out[k] = j[k];
  }
  return out;
}

function cliRequestsLoopbackGetOnly(requests, host) {
  return requests.every((r) => r.host === host && (r.method === 'GET' || r.method === 'HEAD'));
}

function makeCliCase(name) {
  return { name, ok: false, failures: [], soft: {}, durationMs: 0, exit: null };
}

function cliGate(c, check, cond, detail) {
  if (!cond) {
    c.ok = false;
    c.failures.push({ check, detail: detail === undefined ? null : detail });
  }
  return !!cond;
}

function cliSoft(c, name, cond) {
  c.soft = c.soft || {};
  c.soft[name] = !!cond;
}

function sameArray(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// 公共基础断言：无 spawn 错误、未超时、退出码、时长 ≤ 20s、单行 JSON、仅回环 mock 收到 GET/HEAD 且只访问 API/SUMS（无 MSI）。
function cliBaseExpect(res, c, expectExit, opts) {
  const o = opts || {};
  c.exit = res.exit;
  c.durationMs = res.durationMs;
  c.timedOut = res.timedOut;
  c.stdoutLines = res.stdoutLines.length;
  if (!cliGate(c, 'noSpawnError', !res.spawnError, res.spawnError)) return false;
  if (!cliGate(c, 'notTimedOut', !res.timedOut, { durationMs: res.durationMs })) return false;
  if (!cliGate(c, 'exitCode', res.exit === expectExit, { expected: expectExit, actual: res.exit, stderr: res.stderr })) return false;
  if (!cliGate(c, 'durationWithin20s', res.durationMs <= CLI_MAX_DURATION_MS, { durationMs: res.durationMs })) return false;
  if (!cliGate(c, 'singleLineJson', res.singleLineJson, { lines: res.stdoutLines.slice(0, 4), parseError: res.jsonParseError, stderr: res.stderr })) return false;
  if (!cliGate(c, 'jsonObject', !!res.json && typeof res.json === 'object', { json: res.json })) return false;
  c.actual = pickCliFields(res.json);
  if (o.skipRequestGuard !== true) {
    const host = `127.0.0.1:${scenario.port}`;
    const paths = scenario.requests.map((r) => r.path);
    cliGate(c, 'requestsLoopbackGetOnly', cliRequestsLoopbackGetOnly(scenario.requests, host), { host, requests: paths });
    cliGate(c, 'requestsOnlyApiOrSums', scenario.requests.every((r) => r.path === API_PATH || r.path === SUMS_PATH), { requests: paths });
    cliGate(c, 'noMsiRequest', !scenario.requests.some((r) => /\.msi$/i.test(r.path)), { requests: paths });
  }
  return true;
}

function cliRequestCounts() {
  const paths = scenario.requests.map((r) => r.path);
  return {
    paths,
    apiCount: paths.filter((p) => p === API_PATH).length,
    sumsCount: paths.filter((p) => p === SUMS_PATH).length,
  };
}

async function expectCliError(name, exe, args, setupFn, errorCode, opts) {
  const o = opts || {};
  const c = makeCliCase(name);
  setupFn();
  const res = await runCliProbe(exe, args);
  const counts = cliRequestCounts();
  c.requests = counts.paths;
  if (!cliBaseExpect(res, c, 1, o)) return c;
  const j = res.json || {};
  cliGate(c, 'okFalse', j.ok === false, { ok: j.ok });
  cliGate(c, 'errorCode', j.errorCode === errorCode, { expected: errorCode, actual: j.errorCode, json: pickCliFields(j) });
  if (j.error !== undefined) cliGate(c, 'errorIsString', typeof j.error === 'string', { error: j.error });
  if (j.state !== undefined) cliGate(c, 'stateError', j.state === 'error', { state: j.state });
  if (j.currentVersion !== undefined) cliGate(c, 'currentVersionShape', !!parseSemver(j.currentVersion), { currentVersion: j.currentVersion });
  if (o.apiCount !== undefined) cliGate(c, 'apiRequestCount', counts.apiCount === o.apiCount, { expected: o.apiCount, actual: counts.apiCount, requests: counts.paths });
  if (o.sequence) cliGate(c, 'sequence', sameArray(counts.paths, o.sequence), { expected: o.sequence, actual: counts.paths });
  if (o.requireSums) cliGate(c, 'sumsRequested', counts.sumsCount >= 1, { requests: counts.paths });
  if (o.forbidSums) cliSoft(c, 'noSumsRequest', counts.sumsCount === 0);
  if (o.extra) o.extra(res, c, j);
  c.ok = c.failures.length === 0;
  return c;
}

async function expectCliUpToDate(name, exe, args, setupFn, opts) {
  const o = opts || {};
  const c = makeCliCase(name);
  setupFn();
  const res = await runCliProbe(exe, args);
  const counts = cliRequestCounts();
  c.requests = counts.paths;
  if (!cliBaseExpect(res, c, 0, o)) return c;
  const j = res.json || {};
  cliGate(c, 'okTrue', j.ok === true, { ok: j.ok });
  cliGate(c, 'stateUpToDate', j.state === 'up_to_date', { state: j.state, json: pickCliFields(j) });
  cliGate(c, 'currentVersionShape', !!parseSemver(j.currentVersion), { currentVersion: j.currentVersion });
  cliGate(c, 'apiRequestCount', counts.apiCount === 1, { expected: 1, actual: counts.apiCount, requests: counts.paths });
  cliSoft(c, 'sumsNotRequested', counts.sumsCount === 0);
  if (o.forbidVersion) {
    const fv = o.forbidVersion;
    const leaked = j.version === fv || j.tag === `v${fv}` || j.asset === `MijingXingyi-${fv}-x64.msi`
      || (j.sha256 !== undefined && j.sha256 !== null && j.sha256 !== '')
      || String(j.notesUrl || '').includes(fv);
    cliGate(c, 'noDowngradeFieldsLeaked', !leaked, { forbidden: fv, actual: pickCliFields(j) });
  }
  if (o.extra) o.extra(res, c, j);
  c.ok = c.failures.length === 0;
  return c;
}

async function expectCliAvailable(name, exe, args, setupFn, expectedVersion, expectedHash, opts) {
  const o = opts || {};
  const c = makeCliCase(name);
  setupFn();
  const res = await runCliProbe(exe, args);
  const counts = cliRequestCounts();
  c.requests = counts.paths;
  if (!cliBaseExpect(res, c, 0, o)) return c;
  const j = res.json || {};
  const msiName = `MijingXingyi-${expectedVersion}-x64.msi`;
  cliGate(c, 'okTrue', j.ok === true, { ok: j.ok });
  cliGate(c, 'stateAvailable', j.state === 'available', { state: j.state, json: pickCliFields(j) });
  cliGate(c, 'currentVersionShape', !!parseSemver(j.currentVersion), { currentVersion: j.currentVersion });
  cliGate(c, 'version', j.version === expectedVersion, { expected: expectedVersion, actual: j.version });
  cliGate(c, 'tag', j.tag === `v${expectedVersion}`, { expected: `v${expectedVersion}`, actual: j.tag });
  cliGate(c, 'asset', j.asset === msiName, { expected: msiName, actual: j.asset });
  cliGate(c, 'notesUrl', typeof j.notesUrl === 'string' && j.notesUrl.startsWith(RELEASES_URL_PREFIX) && j.notesUrl.includes(`/tag/v${expectedVersion}`), { notesUrl: j.notesUrl });
  cliGate(c, 'sumsOk', j.sumsOk === true, { sumsOk: j.sumsOk });
  cliGate(c, 'sha256', typeof j.sha256 === 'string' && j.sha256.toLowerCase() === String(expectedHash).toLowerCase(), { expected: expectedHash, actual: j.sha256 });
  cliGate(c, 'sequenceApiThenSums', sameArray(counts.paths, [API_PATH, SUMS_PATH]), { expected: [API_PATH, SUMS_PATH], actual: counts.paths });
  if (o.extra) o.extra(res, c, j);
  c.ok = c.failures.length === 0;
  return c;
}

// ---------------------------------------------------------------------------
// 子用例 A：--check-update CLI（mock，不启动 UI）
// ---------------------------------------------------------------------------

async function runSubcaseA(exe, sourceVersion) {
  const result = {
    ok: false,
    skipped: false,
    skipReason: null,
    cases: [],
    failures: [],
    meta: { mockHonored: false, sourceVersion: sourceVersion || null },
  };
  const cases = [];
  const push = (c) => {
    cases.push(c);
    if (!c.ok) result.failures.push({ case: c.name, failures: c.failures });
  };

  // A0：404（无 Release）→ up_to_date，并输出 currentVersion；同时证明 CLI 确实采用回环 MIJING_UPDATE_API（mockHonored）。
  setupApiStatus('probe', 404, null);
  const a0Res = await runCliProbe(exe, ['--check-update']);
  const a0Counts = cliRequestCounts();
  const a0 = makeCliCase('A0_404_noRelease_upToDate_returnsCurrentVersion');
  a0.requests = a0Counts.paths;
  if (cliBaseExpect(a0Res, a0, 0)) {
    const j = a0Res.json || {};
    cliGate(a0, 'okTrue', j.ok === true, { ok: j.ok });
    cliGate(a0, 'stateUpToDate', j.state === 'up_to_date', { state: j.state, json: pickCliFields(j) });
    cliGate(a0, 'currentVersionShape', !!parseSemver(j.currentVersion), { currentVersion: j.currentVersion });
    cliGate(a0, 'requestsOnlyApi', sameArray(a0Counts.paths, [API_PATH]), { requests: a0Counts.paths });
  }
  a0.ok = a0.failures.length === 0;
  result.meta.mockHonored = a0Counts.paths.includes(API_PATH);
  const cliVersion = parseSemver((a0Res.json || {}).currentVersion) ? a0Res.json.currentVersion : null;
  result.meta.cliVersion = cliVersion;
  result.meta.sourceVersionMatchesCli = !!(cliVersion && sourceVersion && cliVersion === sourceVersion);
  if (!result.meta.mockHonored) {
    cliGate(a0, 'mockHonored', false, { detail: '回环 mock 未收到 API 请求，无法确认 CLI 使用 MIJING_UPDATE_API', requests: a0Counts.paths, stdout: a0Res.stdoutRaw, stderr: a0Res.stderr });
    result.meta.suspectRealNetwork = true;
  }
  push(a0);
  result.cases = cases;
  if (!result.meta.mockHonored) {
    result.skipReason = 'CLI 未向回环 mock 发起请求（可能尚未实现 MIJING_UPDATE_API / --check-update）；为防真实外联，跳过 A 其余用例、B 与 C';
    result.ok = false;
    return result;
  }
  if (!cliVersion) {
    result.skipReason = 'A0 未返回合法 currentVersion，无法动态构造更高版本；跳过 A 其余用例、B 与 C';
    result.ok = false;
    return result;
  }

  const current = cliVersion;
  const base = bumpMinor(current);
  const lower = strictLowerSemver(current);
  let semverProbe = '2.10.0';
  if (!(compareSemver(semverProbe, current) > 0)) {
    const p = parseSemver(current);
    semverProbe = `${p.major}.${p.minor + 1}.10`;
  }
  result.meta.currentVersion = current;
  result.meta.lowerVersion = lower;
  result.meta.baseVersion = base;
  result.meta.semverProbeVersion = semverProbe;
  result.meta.patchVersions = {
    patch1: bumpPatch(base, 1),
    patch2: bumpPatch(base, 2),
    patch3: bumpPatch(base, 3),
    patch4: bumpPatch(base, 4),
    patch5: bumpPatch(base, 5),
  };

  const cliBytes = buildFakeMsi('cli-available-' + base);
  const cliHash = sha256Hex(cliBytes);
  const semverBytes = buildFakeMsi('cli-semver-' + semverProbe);
  const semverHash = sha256Hex(semverBytes);

  push(await expectCliAvailable('A1_higherVersion_available_fieldsAndSequence', exe, ['--check-update'],
    () => setupAvailableScenario(base, { msiBytes: cliBytes, chunkDelayMs: 0 }), base, cliHash));
  push(await expectCliAvailable('A1b_withJsonFlag_sameContract', exe, ['--check-update', '--json'],
    () => setupAvailableScenario(base, { msiBytes: cliBytes, chunkDelayMs: 0 }), base, cliHash));
  push(await expectCliUpToDate('A2_tagEqualsCurrent_upToDate', exe, ['--check-update'],
    () => setupAvailableScenario(current, { chunkDelayMs: 0 })));
  push(await expectCliUpToDate('A3_tagLowerThanCurrent_upToDate_noDowngrade', exe, ['--check-update'],
    () => setupAvailableScenario(lower, { chunkDelayMs: 0 }), { forbidVersion: lower }));
  push(await expectCliUpToDate('A4_prereleaseBetaTag_true_upToDate', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, tag: `v${base}-beta.1`, prerelease: true })));
  push(await expectCliUpToDate('A5_rcSuffixTag_prereleaseFalse_upToDate', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, tag: `v${base}-rc.1`, prerelease: false })));
  push(await expectCliUpToDate('A6_buildMetadataTag_upToDate', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, tag: `v${base}+build.7`, prerelease: false })));
  push(await expectCliAvailable('A7_semverCompare_v2_10_0_available', exe, ['--check-update'],
    () => setupAvailableScenario(semverProbe, { msiBytes: semverBytes, chunkDelayMs: 0 }), semverProbe, semverHash));

  const wrongAssetVersion = bumpPatch(base, 9);
  push(await expectCliError('A8_onlyArm64Asset_assetMissing', exe, ['--check-update'],
    () => setupAvailableScenario(base, {
      chunkDelayMs: 0,
      assets: [
        { name: `MijingXingyi-${base}-arm64.msi`, browser_download_url: `${scenario.baseUrl}/assets/MijingXingyi-${base}-arm64.msi`, size: 8192 },
        { name: 'SHA256SUMS.txt', browser_download_url: `${scenario.baseUrl}${SUMS_PATH}`, size: 140 },
      ],
    }), 'asset_missing', { apiCount: 1, forbidSums: true }));

  push(await expectCliError('A9_msiAssetVersionMismatch_assetMissing', exe, ['--check-update'],
    () => setupAvailableScenario(base, {
      chunkDelayMs: 0,
      assets: [
        { name: `MijingXingyi-${wrongAssetVersion}-x64.msi`, browser_download_url: `${scenario.baseUrl}/assets/MijingXingyi-${wrongAssetVersion}-x64.msi`, size: 8192 },
        { name: 'SHA256SUMS.txt', browser_download_url: `${scenario.baseUrl}${SUMS_PATH}`, size: 140 },
      ],
    }), 'asset_missing', { apiCount: 1, forbidSums: true }));

  push(await expectCliError('A10_duplicateMsiAssets_assetMissing', exe, ['--check-update'],
    () => setupAvailableScenario(base, {
      chunkDelayMs: 0,
      assets: [
        { name: `MijingXingyi-${base}-x64.msi`, browser_download_url: `${scenario.baseUrl}/assets/MijingXingyi-${base}-x64.msi`, size: 8192 },
        { name: `MijingXingyi-${base}-x64.msi`, browser_download_url: `${scenario.baseUrl}/assets/MijingXingyi-${base}-x64.msi`, size: 8192 },
        { name: 'SHA256SUMS.txt', browser_download_url: `${scenario.baseUrl}${SUMS_PATH}`, size: 140 },
      ],
    }), 'asset_missing', { apiCount: 1, forbidSums: true }));

  push(await expectCliError('A11_sumsMissingMsiEntry_shaMissing_noMsi', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, sums: makeSumsText(base, cliHash, { omitMsi: true }) }),
    'sha_missing', { apiCount: 1, requireSums: true }));

  push(await expectCliError('A12_sumsMalformed_shaMissing', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, sums: 'not-a-valid-sums-file' }),
    'sha_missing', { apiCount: 1, requireSums: true }));

  push(await expectCliError('A13_msiUrlHostEvilExample_urlNotAllowed', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, msiUrl: `https://evil.example/MijingXingyi-${base}-x64.msi` }),
    'url_not_allowed', { apiCount: 1, forbidSums: true }));

  push(await expectCliError('A14_sumsUrlHostEvilExample_urlNotAllowed', exe, ['--check-update'],
    () => setupAvailableScenario(base, { chunkDelayMs: 0, sumsUrl: 'https://evil.example/SHA256SUMS.txt' }),
    'url_not_allowed', { apiCount: 1, forbidSums: true }));

  push(await expectCliError('A15_403RateLimited_noRetry', exe, ['--check-update'],
    () => setupApiStatus(base, 403, { 'X-RateLimit-Remaining': '0', 'Retry-After': '30' }),
    'rate_limited', { apiCount: 1 }));

  push(await expectCliError('A16_429RateLimited_noRetry', exe, ['--check-update'],
    () => setupApiStatus(base, 429, { 'Retry-After': '7' }),
    'rate_limited', { apiCount: 1 }));

  push(await expectCliError('A17_500_httpError_retriedOnce', exe, ['--check-update'],
    () => setupApiStatus(base, 500, null),
    'http', { apiCount: 2 }));

  // A18：四段非法 tag（如 v2.3.0.0）。设计对“非法 tag”存在两种可接受语义：
  //   (a) 严格解析失败 → error/parse，退出码 1（设计 5.x tag_name 必须 TryParseSemver 成功，否则 parse）；
  //   (b) 非纯三段发布 tag 视为无更新 → up_to_date，退出码 0（设计状态机“非法 tag → up_to_date”）。
  // 两者均由实现选择，但绝不可判为 available，也不得请求 SUMS/MSI。
  {
    const c = makeCliCase('A18_illegalFourPartTag_rejectedNotAvailable');
    setupAvailableScenario(base, { chunkDelayMs: 0, tag: `v${base}.0`, prerelease: false });
    const res = await runCliProbe(exe, ['--check-update']);
    const counts = cliRequestCounts();
    c.requests = counts.paths;
    c.exit = res.exit;
    c.durationMs = res.durationMs;
    c.timedOut = res.timedOut;
    let baseOk = true;
    baseOk = cliGate(c, 'noSpawnError', !res.spawnError, res.spawnError) && baseOk;
    baseOk = cliGate(c, 'notTimedOut', !res.timedOut, { durationMs: res.durationMs }) && baseOk;
    baseOk = cliGate(c, 'exitCodeZeroOrOne', res.exit === 0 || res.exit === 1, { exit: res.exit, stderr: res.stderr }) && baseOk;
    baseOk = cliGate(c, 'durationWithin20s', res.durationMs <= CLI_MAX_DURATION_MS, { durationMs: res.durationMs }) && baseOk;
    baseOk = cliGate(c, 'singleLineJson', res.singleLineJson, { lines: res.stdoutLines.slice(0, 4), parseError: res.jsonParseError, stderr: res.stderr }) && baseOk;
    baseOk = cliGate(c, 'jsonObject', !!res.json && typeof res.json === 'object', { json: res.json }) && baseOk;
    const host = `127.0.0.1:${scenario.port}`;
    baseOk = cliGate(c, 'requestsLoopbackGetOnly', cliRequestsLoopbackGetOnly(scenario.requests, host), { host, requests: counts.paths }) && baseOk;
    baseOk = cliGate(c, 'requestsOnlyApiOrSums', scenario.requests.every((r) => r.path === API_PATH || r.path === SUMS_PATH), { requests: counts.paths }) && baseOk;
    baseOk = cliGate(c, 'noMsiRequest', !scenario.requests.some((r) => /\.msi$/i.test(r.path)), { requests: counts.paths }) && baseOk;
    if (baseOk) {
      const j = res.json || {};
      c.actual = pickCliFields(j);
      cliGate(c, 'neverAvailable', j.state !== 'available' && j.ok !== true, { state: j.state, ok: j.ok, json: c.actual });
      const parsePath = res.exit === 1 && j.ok === false && j.errorCode === 'parse' && (j.state === undefined || j.state === 'error');
      const upToDatePath = res.exit === 0 && j.ok === true && j.state === 'up_to_date';
      cliGate(c, 'parseOrUpToDate', parsePath || upToDatePath, { exit: res.exit, json: c.actual });
      cliGate(c, 'apiRequestCount', counts.apiCount === 1, { expected: 1, actual: counts.apiCount, requests: counts.paths });
      cliSoft(c, 'sumsNotRequested', counts.sumsCount === 0);
    }
    c.ok = c.failures.length === 0;
    push(c);
  }

  result.cases = cases;
  result.ok = cases.length > 0 && result.failures.length === 0;
  return result;
}

// ---------------------------------------------------------------------------
// 子用例 C：非回环/恶意 MIJING_UPDATE_API 拒绝（CLI 零外联）
// ---------------------------------------------------------------------------

async function runSubcaseC(exe, meta) {
  const result = { ok: false, skipped: false, skipReason: null, cases: [], failures: [] };
  if (!meta || !meta.mockHonored || !meta.currentVersion) {
    result.skipped = true;
    result.skipReason = '子用例 A 未证明 CLI 采用回环 MIJING_UPDATE_API（mockHonored=false），跳过 C 以防疑似真实外联';
    return result;
  }
  const cases = [];
  const push = (c) => {
    cases.push(c);
    if (!c.ok) result.failures.push({ case: c.name, failures: c.failures });
  };
  const defs = [
    { name: 'C0_nonLoopbackApi_192_0_2_1_rejected', api: 'http://192.0.2.1', maxMs: 10000 },
    { name: 'C1_httpsEvilExample_rejected', api: 'https://evil.example', maxMs: 10000 },
    { name: 'C2_lookalikeHost_localhostEvilExample_rejected', api: 'http://localhost.evil.example', maxMs: 10000 },
  ];
  const mockPort = scenario.port;
  for (const def of defs) {
    setupAvailableScenario(meta.baseVersion || bumpMinor(meta.currentVersion), { chunkDelayMs: 0 });
    scenario.requests.length = 0;
    scenario.allRequests.length = 0;
    const c = makeCliCase(def.name);
    const res = await runCliProbe(exe, ['--check-update'], { MIJING_UPDATE_API: def.api });
    c.requests = scenario.requests.map((r) => r.path);
    if (cliBaseExpect(res, c, 1, { skipRequestGuard: true })) {
      const j = res.json || {};
      cliGate(c, 'okFalse', j.ok === false, { ok: j.ok });
      cliGate(c, 'errorCode', j.errorCode === 'url_not_allowed', { expected: 'url_not_allowed', actual: j.errorCode, json: pickCliFields(j) });
      if (j.state !== undefined) cliGate(c, 'stateError', j.state === 'error', { state: j.state });
      cliGate(c, 'durationWithin10s', res.durationMs <= def.maxMs, { durationMs: res.durationMs });
      cliGate(c, 'mockRequestsZero', scenario.requests.length === 0 && scenario.allRequests.length === 0, { requests: c.requests, mockPort });
    }
    c.ok = c.failures.length === 0;
    push(c);
  }
  result.cases = cases;
  result.ok = cases.length > 0 && result.failures.length === 0;
  return result;
}

// ---------------------------------------------------------------------------
// 页面 / CDP 辅助（in-host 子用例 B）
// ---------------------------------------------------------------------------

const UPDATE_STATE_EXPR = `(function () {
  function vis(el) {
    if (!el) return { present: false, visible: false };
    var cs = window.getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    var hiddenAttr = el.hasAttribute('hidden');
    var hiddenClass = el.classList.contains('hidden');
    var visible = !hiddenAttr && !hiddenClass && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0 && rect.width > 0 && rect.height > 0;
    return { present: true, visible: visible, hiddenAttr: hiddenAttr, hiddenClass: hiddenClass, display: cs.display, visibility: cs.visibility, opacity: cs.opacity, width: Math.round(rect.width), height: Math.round(rect.height) };
  }
  function txt(el) { return el ? String(el.textContent || '').replace(/\\s+/g, ' ').trim() : null; }
  function btn(id) {
    var el = document.getElementById(id);
    var v = vis(el);
    return { present: v.present, visible: v.visible, hiddenClass: v.hiddenClass, hiddenAttr: v.hiddenAttr, text: txt(el), disabled: el ? !!el.disabled : null };
  }
  var host = window.__MJ_HOST__ || null;
  var upd = host && host.update ? host.update : null;
  var section = document.getElementById('update-section');
  var panel = document.getElementById('control-panel');
  var consoleWrap = panel ? panel.parentElement : null;
  var consoleHidden = !!(consoleWrap && consoleWrap.classList.contains('xg-console-hidden'));
  var fill = document.getElementById('update-progress-fill');
  var wrap = document.getElementById('update-progress-wrap');
  var banner = document.getElementById('update-banner');
  var compact = document.getElementById('update-compact');
  var fillStyleWidth = fill ? String((fill.style && fill.style.width) || '') : null;
  var fillRect = fill ? fill.getBoundingClientRect() : null;
  var wrapRect = wrap ? wrap.getBoundingClientRect() : null;
  var out = {
    hostPresent: !!host,
    consoleHidden: consoleHidden,
    update: upd ? {
      type: upd.type || null,
      state: upd.state,
      currentVersion: upd.currentVersion,
      version: upd.version,
      tag: upd.tag,
      asset: upd.asset,
      notesUrl: upd.notesUrl,
      progress: upd.progress,
      downloaded: upd.downloaded,
      total: upd.total,
      error: upd.error,
      errorCode: upd.errorCode,
      autoCheck: upd.autoCheck,
      autoInstall: upd.autoInstall,
      lastCheckUtc: upd.lastCheckUtc
    } : null,
    section: vis(section),
    bannerVisible: vis(banner).visible,
    compactVisible: vis(compact).visible,
    title: txt(document.getElementById('update-title')),
    sub: txt(document.getElementById('update-sub')),
    versionText: txt(document.getElementById('update-version')),
    compactText: txt(document.getElementById('update-compact-text')),
    primary: btn('btn-update-primary'),
    notes: btn('btn-update-notes'),
    checkBtn: btn('btn-update-check'),
    progressWrapVisible: vis(wrap).visible,
    progressWidth: fillStyleWidth,
    progressWidthComputed: fillRect ? Math.round(fillRect.width) : null,
    progressWrapWidth: wrapRect ? Math.round(wrapRect.width) : null
  };
  return JSON.stringify(out);
})()`;

async function evalUpdateStateRaw(cdp) {
  const raw = await smoke.evalPage(cdp, UPDATE_STATE_EXPR);
  if (typeof raw === 'string') return JSON.parse(raw);
  return raw;
}

// 控制台空闲 4s 后会自动隐藏（wrapper 加 xg-console-hidden，visibility 继承为 hidden），
// 属于预期的 UI 行为而非更新面板状态。DOM 断言前临时移除该类并等待过渡生效，避免误报 visible:false。
async function revealConsole(cdp) {
  await smoke.evalPage(cdp, `(function () {
    var p = document.getElementById('control-panel');
    var w = p ? p.parentElement : null;
    if (w && w.classList.contains('xg-console-hidden')) {
      w.classList.remove('xg-console-hidden');
      return 'revealed';
    }
    return 'already-visible';
  })()`);
}

async function evalUpdateState(cdp) {
  let snap = await evalUpdateStateRaw(cdp);
  if (snap && snap.consoleHidden) {
    await revealConsole(cdp);
    await sleep(120);
    snap = await evalUpdateStateRaw(cdp);
  }
  return snap;
}

async function postUpdateMessage(cdp, msg) {
  const expr = `(function () {
    var w = window.chrome && window.chrome.webview;
    if (!w || typeof w.postMessage !== 'function') return 'no-bridge';
    w.postMessage(${JSON.stringify(msg)});
    return 'sent';
  })()`;
  const r = await smoke.evalPage(cdp, expr);
  return typeof r === 'string' ? r : String(r);
}

async function setUpdateSetting(cdp, key, value) {
  return postUpdateMessage(cdp, { type: 'setUpdateSetting', key, value: !!value });
}

async function clickElement(cdp, id) {
  const expr = `(function () {
    var el = document.getElementById(${JSON.stringify(id)});
    if (!el) return 'missing';
    if (el.disabled) return 'disabled';
    var cs = window.getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || rect.width <= 0 || rect.height <= 0) return 'not-visible';
    el.click();
    return 'clicked';
  })()`;
  const r = await smoke.evalPage(cdp, expr);
  return typeof r === 'string' ? r : String(r);
}

function parseWidthPct(w) {
  const m = /^\s*([0-9]+(?:\.[0-9]+)?)\s*%\s*$/.exec(String(w == null ? '' : w));
  return m ? Number(m[1]) : NaN;
}

async function waitFor(fn, timeoutMs, intervalMs) {
  const deadline = nowMs() + timeoutMs;
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_e) { v = false; }
    if (v) return v;
    if (nowMs() >= deadline) return false;
    await sleep(intervalMs || 50);
  }
}

async function waitForUpdateState(cdp, pred, timeoutMs, opts) {
  const o = opts || {};
  const interval = o.intervalMs || 50;
  const deadline = nowMs() + timeoutMs;
  const states = [];
  let last = null;
  let lastError = null;
  for (;;) {
    try {
      const snap = await evalUpdateState(cdp);
      last = snap;
      const st = snap && snap.update && snap.update.state;
      if (st) states.push(st);
      if (o.onSample) {
        try { o.onSample(snap, st); } catch (_e) { /* ignore sample callback errors */ }
      }
      if (snap && pred(snap)) return { ok: true, state: snap, states };
    } catch (e) {
      lastError = String((e && e.message) || e);
    }
    if (nowMs() >= deadline) return { ok: false, state: last, states, error: lastError };
    await sleep(interval);
  }
}

async function observeUpdateStates(cdp, durationMs, intervalMs) {
  const deadline = nowMs() + durationMs;
  const states = [];
  let last = null;
  while (nowMs() < deadline) {
    try {
      const snap = await evalUpdateState(cdp);
      last = snap;
      const st = snap && snap.update && snap.update.state;
      if (st) states.push(st);
    } catch (_e) { /* ignore */ }
    await sleep(intervalMs || 60);
  }
  return { states, last };
}

function readRunLines(marker) {
  try {
    const slice = smoke.readHostLogSince(marker, { maxLines: 8000 });
    return slice.lines || [];
  } catch (_e) {
    return [];
  }
}

async function waitForLog(marker, fromCount, pred, timeoutMs) {
  const deadline = nowMs() + timeoutMs;
  for (;;) {
    const all = readRunLines(marker);
    const delta = all.slice(Math.min(fromCount, all.length));
    if (pred(delta, all)) return { ok: true, lines: delta, all };
    if (nowMs() >= deadline) return { ok: false, lines: delta, all };
    await sleep(80);
  }
}

function readSettingFile() {
  try {
    const bytes = fs.readFileSync(SETTING_FILE);
    return { exists: true, bytes, text: bytes.toString('utf8') };
  } catch (_e) {
    return { exists: false, bytes: null, text: '' };
  }
}

function settingHas(key, value) {
  const f = readSettingFile();
  if (!f.exists) return false;
  return f.text.split(/\r?\n/).some((l) => l.trim() === `${key}=${value}`);
}

function buildUpdateHostEnv(cdpPort) {
  const env = copyEnvWithoutUpdateTestFlags(process.env);
  env.MIJING_TEST_NO_SYSTEM_CURSOR = '1';
  env.MIJING_UPDATE_API = scenario.baseUrl;
  env.MIJING_UPDATE_DIR = TMP_ROOT;
  env.MIJING_UPDATE_STARTUP_DELAY_MS = String(STARTUP_DELAY_MS);
  env.MIJING_UPDATE_INTERVAL_MS = String(INTERVAL_MS);
  env.MIJING_UPDATE_RETRY_DELAY_MS = String(RETRY_DELAY_MS);
  const existing = env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;
  const flag = `--remote-debugging-port=${cdpPort}`;
  if (!existing) env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = flag;
  else if (!existing.includes('--remote-debugging-port=')) env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = existing + ' ' + flag;
  return env;
}

function hostProcessAlive(child) {
  return !!(child && child.exitCode === null && child.signalCode === null && !child.spawnError);
}

// ---------------------------------------------------------------------------
// 子用例 B 阶段函数
// ---------------------------------------------------------------------------

async function bInitialPhase(env) {
  const { cdp, cb, scb, result, nextVersion, currentVersion, logMarker, sample, initialHash } = env;
  const readyWait = await waitForUpdateState(
    cdp,
    (s) => s.update && s.update.state === 'ready' && s.update.version === nextVersion,
    25000,
    {
      intervalMs: 40,
      onSample: (snap, st) => {
        if (st) sample.states.push(st);
        if (st === 'downloading' && !sample.downloading) {
          sample.downloading = {
            elapsedMs: nowMs() - env.startedAt,
            progress: snap.update ? snap.update.progress : null,
            progressWidth: snap.progressWidth,
            progressWrapVisible: snap.progressWrapVisible,
            primaryText: snap.primary ? snap.primary.text : null,
            primaryDisabled: snap.primary ? snap.primary.disabled : null,
            title: snap.title,
          };
        }
        const w = parseWidthPct(snap.progressWidth);
        if (!Number.isNaN(w) && w > sample.maxProgressWidthPct) sample.maxProgressWidthPct = w;
        if (!Number.isNaN(w) && w > 0 && sample.progressSamples.length < 12) {
          sample.progressSamples.push({ state: st || null, width: snap.progressWidth, progress: snap.update ? snap.update.progress : null });
        }
      },
    }
  );
  result.samples = sample;
  if (!readyWait.ok) {
    cb('b_initialReadyReached', false, { states: unique(readyWait.states), lastState: readyWait.state && readyWait.state.update });
    result.initialState = readyWait.state;
    result.aborted = 'initialReady';
    return false;
  }
  cb('b_initialReadyReached', true);

  const snap = readyWait.state;
  const u = snap.update || {};
  cb('b_noPageExceptions', env.pageEvents.exceptions.length === 0, env.pageEvents.exceptions);
  scb('b_noPageConsoleErrors', env.pageEvents.consoleErrors.length === 0, env.pageEvents.consoleErrors);

  cb('b_initialStateReady', u.state === 'ready' && u.version === nextVersion && u.currentVersion === currentVersion, { state: u.state, version: u.version, currentVersion: u.currentVersion, expectedVersion: nextVersion });
  cb('b_initialProgress100', u.progress === 100, { progress: u.progress, downloaded: u.downloaded, total: u.total });
  cb('b_initialMetaFields', u.type === 'updateStatus' && u.tag === `v${nextVersion}` && u.asset === `MijingXingyi-${nextVersion}-x64.msi` && u.autoCheck === true && u.autoInstall === false && !u.error && !u.errorCode, { type: u.type, tag: u.tag, asset: u.asset, autoCheck: u.autoCheck, autoInstall: u.autoInstall, error: u.error, errorCode: u.errorCode });
  cb('b_initialNotesUrl', typeof u.notesUrl === 'string' && u.notesUrl.startsWith(RELEASES_URL_PREFIX) && u.notesUrl.includes(`/tag/v${nextVersion}`), { notesUrl: u.notesUrl });

  cb('b_initialDomSectionVisible', !!snap.section && snap.section.present === true && snap.section.visible === true && snap.section.hiddenClass === false && snap.section.hiddenAttr === false, snap.section);
  cb('b_initialDomReadyTitle', snap.title === `更新 v${nextVersion} 已就绪`, { title: snap.title, expected: `更新 v${nextVersion} 已就绪` });
  cb('b_initialDomPrimaryEnabled', !!snap.primary && snap.primary.visible === true && snap.primary.disabled === false && snap.primary.text === '立即更新', snap.primary);
  cb('b_initialDomNotesVisible', !!snap.notes && snap.notes.visible === true && snap.notes.disabled === false && snap.notes.text === '查看', snap.notes);
  cb('b_initialDomBannerVisible', snap.bannerVisible === true, { bannerVisible: snap.bannerVisible, compactVisible: snap.compactVisible });
  cb('b_initialDomProgress100', snap.progressWrapVisible === true && parseWidthPct(snap.progressWidth) === 100, { progressWrapVisible: snap.progressWrapVisible, progressWidth: snap.progressWidth });

  cb('b_capturedDownloadingState', !!sample.downloading, { states: unique(sample.states), sample: sample.downloading });
  cb('b_capturedProgressWidthGt0', sample.maxProgressWidthPct > 0, { maxProgressWidthPct: sample.maxProgressWidthPct, samples: sample.progressSamples });
  if (sample.downloading) {
    cb('b_downloadingPrimaryDisabled', sample.downloading.primaryDisabled === true, sample.downloading);
    cb('b_downloadingProgressWrapVisible', sample.downloading.progressWrapVisible === true, sample.downloading);
    scb('b_downloadingPrimaryText', /下载中/.test(String(sample.downloading.primaryText || '')), sample.downloading);
  }

  const msiName = `MijingXingyi-${nextVersion}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);
  const msiExists = fs.existsSync(msiPath);
  const msiSha = msiExists ? sha256Hex(fs.readFileSync(msiPath)) : null;
  const msiSize = msiExists ? fs.statSync(msiPath).size : null;
  const updatesNow = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_initialMsiExists', msiExists, { path: msiPath, updates: updatesNow });
  cb('b_initialMsiShaMatches', msiSha === initialHash, { expected: initialHash, actual: msiSha });
  cb('b_initialMsiSizeMatches', msiSize === env.initialMsiSize, { expectedSize: env.initialMsiSize, actualSize: msiSize });
  cb('b_initialNoPartFiles', updatesNow.filter((n) => /\.part$/i.test(n)).length === 0, updatesNow);
  cb('b_initialNoInstallLog', !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), updatesNow);
  cb('b_initialOldMsiRemoved', !fs.existsSync(path.join(UPDATES_DIR, env.oldMsiName)), { oldMsiName: env.oldMsiName, updates: updatesNow });
  cb('b_initialOldPartRemoved', !fs.existsSync(path.join(UPDATES_DIR, 'old.part')), updatesNow);

  const paths = scenario.requests.map((r) => r.path);
  const expected = [API_PATH, SUMS_PATH, `/assets/${msiName}`];
  cb('b_initialMockRequestPrefix', paths.length >= 3 && expected.every((p, i) => paths[i] === p), { expected, actual: paths });
  scb('b_initialMockExactThreeRequests', sameArray(paths, expected), { paths });
  cb('b_initialMockAllLoopback', scenario.requests.every((r) => r.host === `127.0.0.1:${scenario.port}`), scenario.requests.map((r) => ({ host: r.host, path: r.path })));

  const lines = readRunLines(logMarker);
  const upd = lines.filter((l) => l.includes('[update]'));
  cb('b_logMockMode', upd.some((l) => l.includes('[update] mock mode')), upd.slice(0, 6));
  cb('b_logMockModeInstallBlocked', upd.some((l) => l.includes('[update] mock mode') && l.includes('installBlocked=true')), upd.filter((l) => l.includes('[update] mock mode')));
  cb('b_logNoUpdateDisabled', !lines.some((l) => l.includes('[update] disabled')), lines.filter((l) => l.includes('[update] disabled')));
  cb('b_logCheckOkAvailable', upd.some((l) => l.includes('[update] check ok state=available')), upd.slice(0, 12));
  cb('b_logVerified', upd.some((l) => l.includes('[update] verified')), upd.slice(-12));
  cb('b_logReady', upd.some((l) => l.includes('[update] ready')), upd.slice(-12));
  scb('b_logDownloadStart', upd.some((l) => l.includes('[update] download start')), upd.slice(-12));
  scb('b_logDownloadComplete', upd.some((l) => l.includes('[update] download complete')), upd.slice(-12));
  result.initialObservedLog = upd.slice(-20);
  return true;
}

async function bNotesAndPrimaryPhase(env) {
  const { cdp, child, cb, scb, result, nextVersion, logMarker } = env;

  // ---- notes 按钮：mock 模式只写日志，不打开浏览器 ----
  const ready1 = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === nextVersion, 10000, { intervalMs: 60 });
  const notesFrom = readRunLines(logMarker).length;
  const notesClick = ready1.ok ? await clickElement(cdp, 'btn-update-notes') : 'not-ready';
  cb('b_notesClickDispatched', notesClick === 'clicked', { click: notesClick, ready: ready1.ok });
  const notesLog = notesClick === 'clicked'
    ? await waitForLog(logMarker, notesFrom, (delta) => delta.some((l) => l.includes('[update] open notes skipped (mock mode)')), 6000)
    : { ok: false, lines: [] };
  cb('b_logOpenNotesSkipped', notesLog.ok, (notesLog.lines || []).filter((l) => l.includes('[update]')).slice(-6));
  const afterNotes = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === nextVersion, 8000, { intervalMs: 60 });
  cb('b_notesStateStillReady', afterNotes.ok, afterNotes.ok ? null : afterNotes.state);

  // ---- 主按钮（ready 态）：mock 模式阻断安装，应用不退出，状态保持 ready ----
  const ready2 = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === nextVersion, 8000, { intervalMs: 60 });
  const primaryFrom = readRunLines(logMarker).length;
  const primaryClick = ready2.ok ? await clickElement(cdp, 'btn-update-primary') : 'not-ready';
  cb('b_primaryClickDispatched', primaryClick === 'clicked', { click: primaryClick, ready: ready2.ok });
  let primaryLog = { ok: false, lines: [] };
  if (primaryClick === 'clicked') {
    primaryLog = await waitForLog(
      logMarker,
      primaryFrom,
      (delta) => delta.some((l) => l.includes('[update] install blocked (mock mode)')) || delta.some((l) => l.includes('[update] installer launched')),
      8000
    );
  }
  const primaryDelta = primaryLog.lines || [];
  const primaryUpd = primaryDelta.filter((l) => l.includes('[update]'));
  cb('b_logInstallBlocked', primaryDelta.some((l) => l.includes('[update] install blocked (mock mode)')), primaryUpd.slice(-8));
  cb('b_logNoInstallerLaunched', !primaryDelta.some((l) => l.includes('[update] installer launched')), primaryUpd.slice(-8));
  scb('b_logInstallRequestedUser', primaryDelta.some((l) => l.includes('[update] install requested') && l.includes('source=user')), primaryUpd.slice(-8));

  const obs = await observeUpdateStates(cdp, 1000, 60);
  const readyAfterPrimary = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === nextVersion, 8000, { intervalMs: 60 });
  const snap = readyAfterPrimary.state || obs.last;
  const u = (snap && snap.update) || {};
  const statesSeen = unique(obs.states.concat(readyAfterPrimary.states || []));
  cb('b_primaryNeverInstalling', !statesSeen.includes('installing'), { states: statesSeen });
  cb('b_primaryAppAlive', hostProcessAlive(child) && !!snap, { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_primaryStateStaysReady', readyAfterPrimary.ok && u.state === 'ready' && u.version === nextVersion && u.progress === 100 && !u.error && !u.errorCode, { state: u.state, version: u.version, progress: u.progress, error: u.error, errorCode: u.errorCode });
  const updatesAfter = fs.readdirSync(UPDATES_DIR).sort();
  cb('b_primaryNoInstallLog', !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), updatesAfter);
  cb('b_primaryNoPageExceptions', env.pageEvents.exceptions.length === 0, env.pageEvents.exceptions);

  return {
    notesOk: notesClick === 'clicked' && notesLog.ok && afterNotes.ok,
    primaryOk: primaryClick === 'clicked' && primaryLog.ok,
  };
}

async function bSettingsPhase(env) {
  const { cdp, cb, scb } = env;

  const offSent = await setUpdateSetting(cdp, 'autoCheck', false);
  cb('b_setAutoCheckOffSent', offSent === 'sent', { sent: offSent });
  const autoCheck0 = await waitFor(() => settingHas('autoCheck', '0') && settingHas('autoInstall', '0'), 6000, 100);
  cb('b_settingAutoCheck0', autoCheck0, readSettingFile().text);
  const sf = readSettingFile();
  const hasBom = !!(sf.bytes && sf.bytes.length >= 3 && sf.bytes[0] === 0xef && sf.bytes[1] === 0xbb && sf.bytes[2] === 0xbf);
  cb('b_settingFormatOk', sf.exists && !hasBom && !sf.text.includes('\r') && settingHas('autoCheck', '0') && settingHas('autoInstall', '0'), { exists: sf.exists, hasBom, hasCr: sf.text.includes('\r'), text: sf.text });
  const stOff = await waitForUpdateState(cdp, (s) => s.update && s.update.autoCheck === false, 6000, { intervalMs: 60 });
  cb('b_stateAutoCheckFalse', stOff.ok, stOff.state && stOff.state.update);

  const onSent = await setUpdateSetting(cdp, 'autoInstall', true);
  cb('b_setAutoInstallOnSent', onSent === 'sent', { sent: onSent });
  const ai1 = await waitFor(() => settingHas('autoCheck', '0') && settingHas('autoInstall', '1'), 6000, 100);
  cb('b_settingAutoInstall1', ai1, readSettingFile().text);
  const stOn = await waitForUpdateState(cdp, (s) => s.update && s.update.autoInstall === true && s.update.autoCheck === false, 6000, { intervalMs: 60 });
  cb('b_stateAutoInstallTrue', stOn.ok, stOn.state && stOn.state.update);

  // autoCheck=0 后不应再有周期检查请求（等待 INTERVAL_MS × 2）
  await sleep(400);
  scenario.requests.length = 0;
  await sleep(INTERVAL_MS * 2 + 600);
  const suppressed = scenario.requests.filter((r) => r.path === API_PATH);
  cb('b_noPeriodicCheckWhileAutoCheckOff', suppressed.length === 0, { intervalMs: INTERVAL_MS, requests: scenario.requests.slice(0, 8) });

  // 重新开启 autoCheck，应在一个周期内发起检查（release 置空 → 404 → up_to_date，避免触发下载）
  scenario.release = null;
  scenario.requests.length = 0;
  const reSent = await setUpdateSetting(cdp, 'autoCheck', true);
  const reSentAt = nowMs();
  cb('b_setAutoCheckOnSent', reSent === 'sent', { sent: reSent });
  const set1 = await waitFor(() => settingHas('autoCheck', '1') && settingHas('autoInstall', '1'), 6000, 100);
  cb('b_settingAutoCheck1', set1, readSettingFile().text);
  const periodicHit = await waitFor(() => scenario.requests.some((r) => r.path === API_PATH), 4500, 40);
  const periodicDelayMs = nowMs() - reSentAt;
  cb('b_periodicCheckAfterReenable', periodicHit, { periodicDelayMs, intervalMs: INTERVAL_MS, requests: scenario.requests.slice(0, 5) });
  scb('b_periodicCheckWithin3500ms', periodicHit && periodicDelayMs <= 3500, { periodicDelayMs });
  scb('b_periodicStateNotError', !!periodicHit, { requests: scenario.requests.slice(0, 5) });

  // 为 autoInstall 阶段准备：autoCheck=0、autoInstall=1
  const backSent = await setUpdateSetting(cdp, 'autoCheck', false);
  const back = await waitFor(() => settingHas('autoCheck', '0') && settingHas('autoInstall', '1'), 6000, 100);
  cb('b_setAutoCheckOffAgain', backSent === 'sent' && back, { sent: backSent, text: readSettingFile().text });
  const stOff2 = await waitForUpdateState(cdp, (s) => s.update && s.update.autoCheck === false && s.update.autoInstall === true, 6000, { intervalMs: 60 });
  cb('b_readyForAutoInstallPhase', stOff2.ok, stOff2.state && stOff2.state.update);

  scenario.release = null;
  await sleep(400);
  scenario.requests.length = 0;
  return { ok: autoCheck0 && ai1 && suppressed.length === 0 && periodicHit && back };
}

async function bAutoInstallPhase(env) {
  const { cdp, child, cb, scb, result, logMarker, pageEvents, meta } = env;
  const patch1 = bumpPatch(meta.baseVersion, 1);
  const bytes = buildFakeMsi('auto-install-' + patch1);
  const hash = sha256Hex(bytes);
  const msiName = `MijingXingyi-${patch1}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);
  setupAvailableScenario(patch1, { msiBytes: bytes, chunkDelayMs: 20 });
  scenario.requests.length = 0;
  const aiFrom = readRunLines(logMarker).length;
  const sent = await postUpdateMessage(cdp, { type: 'checkUpdate' });
  cb('b_autoInstallCheckDispatched', sent === 'sent', { sent });
  const states = [];
  const ready = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === patch1, 15000, {
    intervalMs: 50,
    onSample: (snap, st) => { if (st) states.push(st); },
  });
  cb('b_autoInstallReadyReached', ready.ok, { states: unique(states.concat(ready.states || [])), last: ready.state && ready.state.update });
  if (!ready.ok) {
    result.autoInstallState = ready.state;
    result.aborted = 'autoInstallReady';
    return false;
  }
  const aiLog = await waitForLog(
    logMarker,
    aiFrom,
    (delta) => delta.some((l) => l.includes('[update] auto-install requested')) && delta.some((l) => l.includes('[update] install blocked (mock mode)')),
    6000
  );
  const aiDelta = aiLog.lines || [];
  const aiUpd = aiDelta.filter((l) => l.includes('[update]'));
  cb('b_logAutoInstallRequested', aiDelta.some((l) => l.includes('[update] auto-install requested')), aiUpd.slice(-10));
  cb('b_logAutoInstallInstallBlocked', aiDelta.some((l) => l.includes('[update] install blocked (mock mode)')), aiUpd.slice(-10));
  cb('b_logAutoInstallNoInstallerLaunched', !aiDelta.some((l) => l.includes('[update] installer launched')), aiUpd.slice(-10));

  const obs = await observeUpdateStates(cdp, 900, 60);
  const still = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === patch1, 8000, { intervalMs: 60 });
  const allStates = unique(states.concat(obs.states, still.states || []));
  const snap = still.state || obs.last;
  const u = (snap && snap.update) || {};
  cb('b_autoInstallNeverInstalling', !allStates.includes('installing'), { states: allStates });
  cb('b_autoInstallStateStaysReady', still.ok && u.state === 'ready' && u.version === patch1 && u.progress === 100 && u.autoInstall === true && !u.error && !u.errorCode, { state: u.state, version: u.version, progress: u.progress, autoInstall: u.autoInstall, error: u.error, errorCode: u.errorCode });
  cb('b_autoInstallAppAlive', hostProcessAlive(child), { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_autoInstallNoPageExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);

  const paths = scenario.requests.map((r) => r.path);
  cb('b_autoInstallDownloadSequence', sameArray(paths.slice(0, 3), [API_PATH, SUMS_PATH, `/assets/${msiName}`]), { paths });
  const exists = fs.existsSync(msiPath);
  const sha = exists ? sha256Hex(fs.readFileSync(msiPath)) : null;
  const list = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_autoInstallMsiExistsAndSha', exists && sha === hash, { exists, expected: hash, actual: sha });
  cb('b_autoInstallNoPartFiles', list.filter((n) => /\.part$/i.test(n)).length === 0, list);
  cb('b_autoInstallNoInstallLog', !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), list);
  const msis = list.filter((n) => /\.msi$/i.test(n));
  cb('b_autoInstallSingleMsiInUpdates', msis.length === 1 && msis[0] === msiName, { msis, list });

  // 重置 autoInstall=0
  const resetSent = await setUpdateSetting(cdp, 'autoInstall', false);
  const resetOk = await waitFor(() => settingHas('autoCheck', '0') && settingHas('autoInstall', '0'), 6000, 100);
  cb('b_autoInstallResetTo0', resetSent === 'sent' && resetOk, { sent: resetSent, text: readSettingFile().text });
  const stReset = await waitForUpdateState(cdp, (s) => s.update && s.update.autoInstall === false, 6000, { intervalMs: 60 });
  scb('b_stateAutoInstallFalse', stReset.ok, stReset.state && stReset.state.update);

  scenario.release = null;
  await sleep(300);
  scenario.requests.length = 0;
  return true;
}

async function bShaMismatchPhase(env) {
  const { cdp, child, cb, scb, result, logMarker, pageEvents, meta } = env;
  const patch2 = bumpPatch(meta.baseVersion, 2);
  const bytes = buildFakeMsi('sha-mismatch-' + patch2);
  const correctHash = sha256Hex(bytes);
  const zeroHash = '0'.repeat(64);
  const msiName = `MijingXingyi-${patch2}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);

  setupAvailableScenario(patch2, {
    msiBytes: bytes,
    sums: makeSumsText(patch2, zeroHash),
    msiUrl: scenario.baseUrl + '/assets/redirect-self',
    redirectSelfTarget: '/assets/' + msiName,
    chunkDelayMs: 10,
  });
  scenario.requests.length = 0;
  const shaFrom = readRunLines(logMarker).length;
  const sent = await postUpdateMessage(cdp, { type: 'checkUpdate' });
  cb('b_shaCheckDispatched', sent === 'sent', { sent });
  const terminal = await waitForUpdateState(
    cdp,
    (s) => s.update && (s.update.state === 'error' || s.update.state === 'ready' || s.update.state === 'up_to_date'),
    15000,
    { intervalMs: 50 }
  );
  await sleep(120);
  const snap = terminal.state || (await evalUpdateState(cdp));
  const u = (snap && snap.update) || {};
  const seenStates = unique(terminal.states || []);
  result.shaTerminalState = snap;

  cb('b_shaMismatchReachedTerminal', terminal.ok, { states: seenStates, last: u });
  cb('b_shaMismatchState', u.state === 'error' && u.errorCode === 'sha_mismatch' && u.error === '安装包校验失败，已取消更新', { state: u.state, errorCode: u.errorCode, error: u.error, version: u.version });
  scb('b_shaMismatchVersion', u.version === patch2, { version: u.version, expected: patch2 });
  cb('b_shaMismatchNeverInstalling', !seenStates.includes('installing') && u.state !== 'installing', { states: seenStates });
  cb('b_shaMismatchDomTitle', typeof snap.title === 'string' && snap.title.includes('失败') && (!u.version || snap.title.includes(`v${patch2}`)), { title: snap.title, version: u.version });
  cb('b_shaMismatchDomSub', snap.sub === u.error && String(snap.sub || '').includes('校验失败'), { sub: snap.sub, error: u.error });
  cb('b_shaMismatchDomPrimary', !!snap.primary && snap.primary.visible === true && snap.primary.text === '重试' && snap.primary.disabled === false, snap.primary);
  cb('b_shaMismatchDomBannerVisible', snap.bannerVisible === true, { bannerVisible: snap.bannerVisible, compactVisible: snap.compactVisible });

  const list1 = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_shaMismatchNoMsiNoPart', !fs.existsSync(msiPath) && list1.filter((n) => /\.part$/i.test(n)).length === 0 && !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), { list: list1, msiName });

  const shaLog = await waitForLog(logMarker, shaFrom, (delta) => delta.some((l) => l.includes('[update] sha256 mismatch')), 5000);
  const shaDelta = shaLog.lines || [];
  const shaUpd = shaDelta.filter((l) => l.includes('[update]'));
  cb('b_logSha256Mismatch', shaLog.ok, shaUpd.slice(-10));
  cb('b_shaMismatchLogNoInstall', !shaDelta.some((l) => l.includes('[update] installer launched')) && !shaDelta.some((l) => l.includes('[update] auto-install requested')), shaUpd.slice(-10));

  const paths1 = scenario.requests.map((r) => r.path);
  const idxApi = paths1.indexOf(API_PATH);
  const idxSums = paths1.indexOf(SUMS_PATH);
  const idxRedirect = paths1.indexOf('/assets/redirect-self');
  const idxMsi = paths1.indexOf(`/assets/${msiName}`);
  const msiCount1 = paths1.filter((p) => p === `/assets/${msiName}`).length;
  cb(
    'b_shaMismatchMockSequence',
    idxApi >= 0 && idxSums > idxApi && idxRedirect > idxSums && idxMsi > idxRedirect && msiCount1 === 1,
    { paths: paths1, idxApi, idxSums, idxRedirect, idxMsi, msiCount1 }
  );
  scb('b_shaMismatchAllRequestsLoopback', scenario.requests.every((r) => r.host === `127.0.0.1:${scenario.port}`), scenario.requests.map((r) => ({ host: r.host, path: r.path })));

  // ---- 修复 SUMS 后点击主按钮（重试 → downloadUpdate）→ 恢复 ready ----
  scenario.sums = makeSumsText(patch2, correctHash);
  scenario.msiBytes = bytes;
  scenario.msiChunkDelayMs = 10;
  // release 保持不变：MSI URL 仍为 /assets/redirect-self
  scenario.requests.length = 0;
  const retryFrom = readRunLines(logMarker).length;
  const retryClick = await clickElement(cdp, 'btn-update-primary');
  cb('b_retryClickDispatched', retryClick === 'clicked', { click: retryClick });
  const retryWait = await waitForUpdateState(cdp, (s) => s.update && s.update.state === 'ready' && s.update.version === patch2, 15000, { intervalMs: 50 });
  const rSnap = retryWait.state;
  const ru = (rSnap && rSnap.update) || {};
  cb('b_retryReadyReached', retryWait.ok, { states: unique(retryWait.states || []), last: ru });
  cb('b_retryStateFields', ru.state === 'ready' && ru.version === patch2 && ru.progress === 100 && !ru.error && !ru.errorCode, { state: ru.state, version: ru.version, progress: ru.progress, error: ru.error, errorCode: ru.errorCode });
  cb('b_retryDomReady', rSnap && rSnap.title === `更新 v${patch2} 已就绪` && !!rSnap.primary && rSnap.primary.visible === true && rSnap.primary.text === '立即更新' && rSnap.primary.disabled === false, { title: rSnap && rSnap.title, primary: rSnap && rSnap.primary });

  const paths2 = scenario.requests.map((r) => r.path);
  const rRedirect = paths2.indexOf('/assets/redirect-self');
  const rMsi = paths2.indexOf(`/assets/${msiName}`);
  const rMsiCount = paths2.filter((p) => p === `/assets/${msiName}`).length;
  const rSumsIdx = paths2.indexOf(SUMS_PATH);
  cb(
    'b_retryUsedRedirectSelf',
    rRedirect >= 0 && rMsi > rRedirect && rMsiCount === 1 && (rSumsIdx < 0 || rSumsIdx < rRedirect),
    { paths: paths2, rSumsIdx, rRedirect, rMsi, rMsiCount }
  );
  const msiExists2 = fs.existsSync(msiPath);
  const msiSha2 = msiExists2 ? sha256Hex(fs.readFileSync(msiPath)) : null;
  const list2 = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_retryMsiExistsShaAndNoPart', msiExists2 && msiSha2 === correctHash && list2.filter((n) => /\.part$/i.test(n)).length === 0 && !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), { exists: msiExists2, expected: correctHash, actual: msiSha2, list: list2 });
  const retryLog = await waitForLog(
    logMarker,
    retryFrom,
    (delta) => delta.some((l) => l.includes('[update] verified')) && delta.some((l) => l.includes('[update] ready')),
    6000
  );
  const retryDelta = retryLog.lines || [];
  cb(
    'b_retryLogVerifiedReady',
    retryLog.ok && !retryDelta.some((l) => l.includes('[update] sha256 mismatch')) && !retryDelta.some((l) => l.includes('[update] installer launched')),
    retryDelta.filter((l) => l.includes('[update]')).slice(-10)
  );
  cb('b_retryAppAlive', hostProcessAlive(child), { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_retryNoPageExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);

  scenario.release = null;
  await sleep(200);
  scenario.requests.length = 0;
  return retryWait.ok;
}

async function bSumsMissingPhase(env) {
  const { cdp, child, cb, scb, logMarker, pageEvents, meta } = env;
  const patch3 = bumpPatch(meta.baseVersion, 3);
  const bytes = buildFakeMsi('sums-missing-' + patch3);
  const msiName = `MijingXingyi-${patch3}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);

  setupAvailableScenario(patch3, {
    msiBytes: bytes,
    sums: makeSumsText(patch3, sha256Hex(bytes), { omitMsi: true }),
    chunkDelayMs: 10,
  });
  scenario.requests.length = 0;
  const from = readRunLines(logMarker).length;
  const sent = await postUpdateMessage(cdp, { type: 'checkUpdate' });
  cb('b_sumsMissingDispatched', sent === 'sent', { sent });
  const terminal = await waitForUpdateState(
    cdp,
    (s) => s.update && (s.update.state === 'error' || s.update.state === 'ready' || s.update.state === 'up_to_date'),
    15000,
    { intervalMs: 50 }
  );
  await sleep(120);
  const snap = terminal.state || (await evalUpdateState(cdp));
  const u = (snap && snap.update) || {};
  const seenStates = unique(terminal.states || []);

  cb('b_sumsMissingReachedTerminal', terminal.ok, { states: seenStates, last: u });
  cb('b_sumsMissingState', u.state === 'error' && u.errorCode === 'sha_missing' && u.error === '校验文件无效，已取消更新', { state: u.state, errorCode: u.errorCode, error: u.error, version: u.version });
  cb('b_sumsMissingNeverInstalling', !seenStates.includes('installing') && u.state !== 'installing', { states: seenStates });
  cb('b_sumsMissingDomTitle', typeof snap.title === 'string' && snap.title.includes('失败'), { title: snap.title });
  cb('b_sumsMissingDomSub', snap.sub === u.error && String(snap.sub || '').includes('校验文件无效'), { sub: snap.sub, error: u.error });
  cb('b_sumsMissingDomPrimary', !!snap.primary && snap.primary.visible === true && snap.primary.text === '重试' && snap.primary.disabled === false, snap.primary);

  const paths = scenario.requests.map((r) => r.path);
  cb('b_sumsMissingNoMsiRequest', paths.length > 0 && paths[0] === API_PATH && paths.includes(SUMS_PATH) && !paths.some((p) => /\.msi$/i.test(p)), { paths });
  scb('b_sumsMissingExactTwoRequests', sameArray(paths, [API_PATH, SUMS_PATH]), { paths });
  cb('b_sumsMissingAllLoopback', scenario.requests.every((r) => r.host === `127.0.0.1:${scenario.port}`), scenario.requests.map((r) => ({ host: r.host, path: r.path })));

  const list = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_sumsMissingNoFiles', !fs.existsSync(msiPath) && list.filter((n) => /\.part$/i.test(n)).length === 0 && !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), { list, msiName });

  const log = await waitForLog(logMarker, from, (delta) => delta.some((l) => l.includes('[update] sha entry missing')), 5000);
  cb('b_logShaEntryMissing', log.ok, (log.lines || []).filter((l) => l.includes('[update]')).slice(-10));
  cb('b_sumsMissingAppAlive', hostProcessAlive(child), { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_sumsMissingNoPageExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);

  scenario.release = null;
  await sleep(200);
  scenario.requests.length = 0;
  return terminal.ok;
}

async function bEvilRedirectPhase(env) {
  const { cdp, child, cb, scb, logMarker, pageEvents, meta } = env;
  const patch4 = bumpPatch(meta.baseVersion, 4);
  const bytes = buildFakeMsi('evil-redirect-' + patch4);
  const msiName = `MijingXingyi-${patch4}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);

  setupAvailableScenario(patch4, {
    msiBytes: bytes,
    sums: makeSumsText(patch4, sha256Hex(bytes)),
    msiUrl: scenario.baseUrl + '/assets/redirect-evil',
    chunkDelayMs: 10,
  });
  scenario.requests.length = 0;
  const from = readRunLines(logMarker).length;
  const sent = await postUpdateMessage(cdp, { type: 'checkUpdate' });
  cb('b_evilRedirectDispatched', sent === 'sent', { sent });
  const terminal = await waitForUpdateState(
    cdp,
    (s) => s.update && (s.update.state === 'error' || s.update.state === 'ready' || s.update.state === 'up_to_date'),
    15000,
    { intervalMs: 50 }
  );
  await sleep(150);
  const snap = terminal.state || (await evalUpdateState(cdp));
  const u = (snap && snap.update) || {};
  const paths1 = scenario.requests.map((r) => r.path);
  await sleep(500);
  const paths2 = scenario.requests.map((r) => r.path);

  cb('b_evilRedirectReachedTerminal', terminal.ok, { states: unique(terminal.states || []), last: u });
  cb('b_evilRedirectState', u.state === 'error' && u.errorCode === 'url_not_allowed' && u.error === '更新源不受信任，已取消', { state: u.state, errorCode: u.errorCode, error: u.error, version: u.version });
  cb('b_evilRedirectDomTitle', typeof snap.title === 'string' && snap.title.includes('失败'), { title: snap.title });
  cb('b_evilRedirectDomSub', snap.sub === u.error && String(snap.sub || '').includes('更新源不受信任'), { sub: snap.sub, error: u.error });
  cb('b_evilRedirectDomPrimary', !!snap.primary && snap.primary.visible === true && snap.primary.text === '重试' && snap.primary.disabled === false, snap.primary);
  cb('b_evilRedirectRequested', paths2.includes('/assets/redirect-evil') && !paths2.some((p) => /\.msi$/i.test(p)), { paths1, paths2 });
  scb('b_evilRedirectExactRequests', sameArray(paths2, [API_PATH, SUMS_PATH, '/assets/redirect-evil']), { paths2 });
  cb('b_evilNoRequestsAfterRedirect', paths2.length === paths1.length && paths1[paths1.length - 1] === '/assets/redirect-evil', { paths1, paths2 });
  cb('b_evilRedirectAllLoopback', scenario.requests.every((r) => r.host === `127.0.0.1:${scenario.port}`), scenario.requests.map((r) => ({ host: r.host, path: r.path })));

  const log = await waitForLog(logMarker, from, (delta) => delta.some((l) => l.includes('[update] url rejected host=evil.example')), 5000);
  cb('b_logUrlRejectedEvil', log.ok, (log.lines || []).filter((l) => l.includes('[update]')).slice(-10));

  const list = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_evilRedirectNoFiles', !fs.existsSync(msiPath) && list.filter((n) => /\.part$/i.test(n)).length === 0 && !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), { list, msiName });
  cb('b_evilRedirectAppAlive', hostProcessAlive(child), { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_evilRedirectNoPageExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);

  scenario.release = null;
  await sleep(200);
  scenario.requests.length = 0;
  return terminal.ok;
}

async function bAssetMissingPhase(env) {
  const { cdp, child, cb, scb, logMarker, pageEvents, meta } = env;
  const patch5 = bumpPatch(meta.baseVersion, 5);
  const bytes = buildFakeMsi('asset-missing-' + patch5);
  const hash = sha256Hex(bytes);
  const sums = makeSumsText(patch5, hash);
  const armName = `MijingXingyi-${patch5}-arm64.msi`;
  const msiName = `MijingXingyi-${patch5}-x64.msi`;
  const msiPath = path.join(UPDATES_DIR, msiName);

  setupAvailableScenario(patch5, {
    msiBytes: bytes,
    sums,
    assets: [
      { name: armName, browser_download_url: `${scenario.baseUrl}/assets/${armName}`, size: bytes.length },
      { name: 'SHA256SUMS.txt', browser_download_url: `${scenario.baseUrl}${SUMS_PATH}`, size: Buffer.byteLength(sums) },
    ],
    chunkDelayMs: 10,
  });
  scenario.requests.length = 0;
  const from = readRunLines(logMarker).length;
  const sent = await postUpdateMessage(cdp, { type: 'checkUpdate' });
  cb('b_assetMissingDispatched', sent === 'sent', { sent });
  const terminal = await waitForUpdateState(
    cdp,
    (s) => s.update && (s.update.state === 'error' || s.update.state === 'ready' || s.update.state === 'up_to_date'),
    15000,
    { intervalMs: 50 }
  );
  await sleep(120);
  const snap = terminal.state || (await evalUpdateState(cdp));
  const u = (snap && snap.update) || {};

  cb('b_assetMissingReachedTerminal', terminal.ok, { states: unique(terminal.states || []), last: u });
  cb('b_assetMissingState', u.state === 'error' && u.errorCode === 'asset_missing' && u.error === '未找到适用于本机的更新安装包', { state: u.state, errorCode: u.errorCode, error: u.error, version: u.version });
  cb('b_assetMissingDomTitle', typeof snap.title === 'string' && snap.title.includes('失败'), { title: snap.title });
  cb('b_assetMissingDomSub', snap.sub === u.error && String(snap.sub || '').includes('未找到适用于本机的更新安装包'), { sub: snap.sub, error: u.error });
  cb('b_assetMissingDomPrimary', !!snap.primary && snap.primary.visible === true && snap.primary.text === '重试' && snap.primary.disabled === false, snap.primary);

  const paths = scenario.requests.map((r) => r.path);
  cb('b_assetMissingOnlyApiRequests', paths.length >= 1 && paths.every((p) => p === API_PATH), { paths });
  scb('b_assetMissingExactOneRequest', sameArray(paths, [API_PATH]), { paths });

  const log = await waitForLog(logMarker, from, (delta) => delta.some((l) => l.includes('[update] asset missing')), 5000);
  cb('b_logAssetMissing', log.ok, (log.lines || []).filter((l) => l.includes('[update]')).slice(-10));

  const list = fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR).sort() : [];
  cb('b_assetMissingNoFiles', !fs.existsSync(msiPath) && list.filter((n) => /\.part$/i.test(n)).length === 0 && !fs.existsSync(path.join(UPDATES_DIR, 'install.log')), { list, msiName });
  cb('b_assetMissingAppAlive', hostProcessAlive(child), { alive: hostProcessAlive(child), exitCode: child && child.exitCode });
  cb('b_assetMissingNoPageExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);

  scenario.release = null;
  await sleep(200);
  scenario.requests.length = 0;
  return terminal.ok;
}

// ---------------------------------------------------------------------------
// 子用例 B：in-host mock 端到端
// ---------------------------------------------------------------------------

async function evalPageHostReady(cdp) {
  try {
    const v = await smoke.evalPage(cdp, `!!(window.__MJ_HOST__ && document.readyState === 'complete')`);
    return v === true;
  } catch (_e) {
    return false;
  }
}

async function runSubcaseB(exe, cdpPort, meta, realBefore) {
  const result = {
    ok: false,
    skipped: false,
    skipReason: null,
    aborted: null,
    fatalError: null,
    pid: null,
    phases: [],
    checks: {},
    softChecks: {},
    failures: [],
    softFailures: [],
    samples: null,
    pageEvents: null,
    logGuard: null,
    mockRequests: null,
    realDir: null,
    cleanup: null,
    versions: null,
  };
  const cb = (name, cond, detail) => {
    result.checks[name] = !!cond;
    if (!cond) result.failures.push({ check: name, detail: detail === undefined ? null : detail });
  };
  const scb = (name, cond, detail) => {
    result.softChecks[name] = !!cond;
    if (!cond) result.softFailures.push({ check: name, detail: detail === undefined ? null : detail });
  };

  const pageEvents = { exceptions: [], consoleErrors: [], logErrors: [] };
  result.pageEvents = pageEvents;
  const sample = { states: [], downloading: null, maxProgressWidthPct: 0, progressSamples: [] };
  result.samples = sample;

  let child = null;
  let cdp = null;
  let env = null;
  let logMarker = null;
  const startedAt = nowMs();

  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    fs.mkdirSync(UPDATES_DIR, { recursive: true });
    const nextVersion = meta.baseVersion;
    const currentVersion = meta.currentVersion;
    const oldMsiName = `MijingXingyi-${meta.lowerVersion || '0.0.1'}-x64.msi`;
    fs.writeFileSync(path.join(UPDATES_DIR, oldMsiName), buildFakeMsi('old-package'));
    fs.writeFileSync(path.join(UPDATES_DIR, 'old.part'), buildFakeMsi('old-partial'));
    const initial = setupAvailableScenario(nextVersion, { msiBytes: buildFakeMsi('initial-' + nextVersion), chunkDelayMs: 20 });
    scenario.allRequests.length = 0;
    result.versions = {
      initial: nextVersion,
      autoInstall: bumpPatch(meta.baseVersion, 1),
      shaMismatch: bumpPatch(meta.baseVersion, 2),
      sumsMissing: bumpPatch(meta.baseVersion, 3),
      evilRedirect: bumpPatch(meta.baseVersion, 4),
      assetMissing: bumpPatch(meta.baseVersion, 5),
    };

    logMarker = smoke.captureLogMarker();
    const envObj = {
      cdp: null,
      child: null,
      cb,
      scb,
      result,
      nextVersion,
      currentVersion,
      logMarker,
      pageEvents,
      sample,
      meta,
      initialHash: initial.hash,
      initialMsiSize: initial.bytes.length,
      oldMsiName,
      startedAt,
    };
    env = envObj;
    result.phases.push({ name: 'prepare', atMs: nowMs() - startedAt, nextVersion, oldMsiName, tmpRoot: TMP_ROOT });

    child = spawn(exe, [`--remote-debugging-port=${cdpPort}`], {
      cwd: path.dirname(exe),
      env: buildUpdateHostEnv(cdpPort),
      stdio: 'ignore',
      windowsHide: false,
    });
    child.spawnError = null;
    child.on('error', (e) => { child.spawnError = e; });
    result.pid = child.pid || null;
    envObj.child = child;

    const target = await smoke.waitForTarget(cdpPort, 30000, { child });
    cdp = await smoke.connect(target.webSocketDebuggerUrl);
    envObj.cdp = cdp;

    cdp.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      const desc = d.exception && (d.exception.description || d.exception.value);
      pageEvents.exceptions.push(smoke.truncate(`${d.text || 'exception'} ${desc || ''} ${d.url || ''}:${d.lineNumber ?? ''}`.trim(), 600));
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : a.description || '')).join(' ');
        pageEvents.consoleErrors.push(smoke.truncate(text, 600));
      }
    });
    cdp.on('Log.entryAdded', (p) => {
      const en = p.entry || {};
      if (en.level === 'error') pageEvents.logErrors.push(smoke.truncate(`${en.text || ''} ${en.url || ''}`.trim(), 600));
    });
    await cdp.send('Runtime.enable');
    for (const m of ['Page.enable', 'Log.enable', 'Network.enable']) {
      try { await cdp.send(m); } catch (_e) { /* 可选域 */ }
    }

    const pageReady = await waitFor(() => evalPageHostReady(cdp), 15000, 100);
    cb('b_pageHostBridge', pageReady, { timeoutMs: 15000, pageEvents });
    if (!pageReady) {
      result.aborted = 'pageHostBridge';
    } else {
      const okInitial = await bInitialPhase(env);
      if (!okInitial) {
        result.phases.push({ name: 'initial', atMs: nowMs() - startedAt, ok: false });
      } else {
        result.phases.push({ name: 'initial', atMs: nowMs() - startedAt, ok: true, states: unique(sample.states) });
        const np = await bNotesAndPrimaryPhase(env);
        result.phases.push({ name: 'notesAndPrimary', atMs: nowMs() - startedAt, ok: !!(np && np.notesOk && np.primaryOk), notesOk: np && np.notesOk, primaryOk: np && np.primaryOk });
        const st = await bSettingsPhase(env);
        result.phases.push({ name: 'settings', atMs: nowMs() - startedAt, ok: !!(st && st.ok) });
        const ai = await bAutoInstallPhase(env);
        result.phases.push({ name: 'autoInstall', atMs: nowMs() - startedAt, ok: !!ai });
        if (ai) {
          const sha = await bShaMismatchPhase(env);
          result.phases.push({ name: 'shaMismatchAndRetry', atMs: nowMs() - startedAt, ok: !!sha });
          const sums = await bSumsMissingPhase(env);
          result.phases.push({ name: 'sumsMissing', atMs: nowMs() - startedAt, ok: !!sums });
          const evil = await bEvilRedirectPhase(env);
          result.phases.push({ name: 'evilRedirect', atMs: nowMs() - startedAt, ok: !!evil });
          const asset = await bAssetMissingPhase(env);
          result.phases.push({ name: 'assetMissing', atMs: nowMs() - startedAt, ok: !!asset });
        }
      }
    }
  } catch (e) {
    result.fatalError = String((e && e.stack) || e);
  } finally {
    if (cdp) {
      try { cdp.close(); } catch (_e) { /* ignore */ }
    }
    if (child) {
      try {
        result.cleanup = await smoke.terminateHost(child, { restoreCursors: false });
      } catch (e) {
        result.cleanup = { ok: false, error: String((e && e.message) || e) };
      }
    }
  }

  // ---- 日志守卫 ----
  if (logMarker) {
    const slice = smoke.readHostLogSince(logMarker, { maxLines: 6000 });
    const lines = slice.lines || [];
    const updateLines = lines.filter((l) => l.includes('[update]'));
    const warnErrorLines = lines.filter((l) => /\[(WARN|ERROR)\]/.test(l));
    const forbidden = lines.filter((l) => /(github\.com|githubusercontent\.com)/i.test(l));
    result.logGuard = {
      exists: slice.exists !== false,
      totalNewLines: slice.totalNewLines || lines.length,
      truncated: !!slice.truncated,
      updateLineCount: updateLines.length,
      warnOrErrorCount: warnErrorLines.length,
      warnOrErrorLines: warnErrorLines.slice(0, 8),
      forbiddenDomainCount: forbidden.length,
      forbiddenDomainLines: forbidden.slice(0, 8),
      mockModeLog: updateLines.filter((l) => l.includes('[update] mock mode')).slice(0, 3),
      disabledLog: updateLines.some((l) => l.includes('[update] disabled')),
      updateLogTail: updateLines.slice(-30),
    };
    cb('b_logNoWarnOrError', warnErrorLines.length === 0, { count: warnErrorLines.length, lines: warnErrorLines.slice(0, 8) });
    cb('b_logNoGithubDomains', forbidden.length === 0, { count: forbidden.length, lines: forbidden.slice(0, 8) });
    cb('b_logHasUpdateLines', updateLines.length > 0, { count: updateLines.length });
    cb('b_logNoUpdateDisabledAfterRun', !result.logGuard.disabledLog, result.logGuard.updateLogTail);
  } else {
    cb('b_logHasUpdateLines', false, '未捕获 logMarker');
  }

  // ---- mock 累计请求守卫 ----
  const allReqs = scenario.allRequests.slice();
  const allowedPaths = new Set([API_PATH, SUMS_PATH, '/assets/redirect-evil', '/assets/redirect-self']);
  const msiRe = /^\/assets\/MijingXingyi-[^/]+-x64\.msi$/;
  const badHost = [];
  const badPath = [];
  for (const r of allReqs) {
    if (r.host !== `127.0.0.1:${scenario.port}`) badHost.push({ host: r.host, path: r.path });
    if (!allowedPaths.has(r.path) && !msiRe.test(r.path)) badPath.push(r.path);
  }
  result.mockRequests = {
    total: allReqs.length,
    uniquePaths: unique(allReqs.map((r) => r.path)),
    badHost: badHost.slice(0, 5),
    badPath: unique(badPath).slice(0, 8),
  };
  cb('b_mockAllRequestsLoopbackAllowed', allReqs.length > 0 && badHost.length === 0 && badPath.length === 0, result.mockRequests);

  // ---- 页面最终守卫 / 清理 / 真实用户目录 ----
  cb('b_pageNoFinalExceptions', pageEvents.exceptions.length === 0, pageEvents.exceptions);
  scb('b_pageNoConsoleErrors', pageEvents.consoleErrors.length === 0 && pageEvents.logErrors.length === 0, pageEvents);
  cb('b_hostCleanupOk', !!(result.cleanup && result.cleanup.ok), result.cleanup);

  const realAfter = snapshotRealDir();
  result.realDir = { before: realBefore, after: realAfter, untouched: JSON.stringify(realBefore) === JSON.stringify(realAfter) };
  cb('b_realUserDirUntouched', result.realDir.untouched, { before: realBefore, after: realAfter });

  result.ok = result.failures.length === 0 && !result.fatalError && !result.aborted;
  return result;
}

// ---------------------------------------------------------------------------
// CLI 入口
// ---------------------------------------------------------------------------

const USAGE = [
  '用法: node scripts/smoke-update.js [--exe <path>] [--port <cdpPort>] [--keep-tmp]',
  '  --exe <path>   被测宿主 exe（默认 dist\\秘境星仪\\秘境星仪.exe）',
  '  --port <n>     WebView2 远程调试端口（默认 9344）',
  '  --keep-tmp     保留临时目录 os.tmpdir()/mijing-update-smoke-<pid> 供排查',
  '',
  '子用例:',
  '  A  --check-update CLI 契约（A0-A18，含 mock 采用探测与离线门控）',
  '  B  in-host mock 端到端（DOM/日志/请求/设置/autoInstall/SHA 失败重试/SUMS 缺失/恶意重定向/资产缺失/旧包清理）',
  '  C  非回环 / 恶意 MIJING_UPDATE_API 拒绝（C0-C2，CLI 零外联）',
].join('\n');

function parseCliArgs(argv) {
  const out = { exe: DEFAULT_EXE, port: DEFAULT_CDP_PORT, keepTmp: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--keep-tmp') out.keepTmp = true;
    else if (a === '--exe') { out.exe = argv[++i]; if (!out.exe) throw new Error('--exe 缺少路径'); }
    else if (a.indexOf('--exe=') === 0) out.exe = a.slice('--exe='.length);
    else if (a === '--port') { out.port = Number(argv[++i]); }
    else if (a.indexOf('--port=') === 0) out.port = Number(a.slice('--port='.length));
    else throw new Error('未知参数: ' + a);
  }
  if (!out.exe) throw new Error('--exe 不能为空');
  if (!Number.isInteger(out.port) || out.port <= 0 || out.port > 65535) throw new Error('--port 非法: ' + out.port);
  out.exe = path.resolve(REPO_ROOT, out.exe);
  return out;
}

function summarizeFailures(report, a, b, c) {
  if (a) {
    if (a.skipReason) report.failures.push({ scope: 'A', check: 'ran', detail: a.skipReason });
    for (const f of a.failures || []) report.failures.push({ scope: 'A', case: f.case, failures: f.failures });
  }
  if (c) {
    if (c.skipped) report.failures.push({ scope: 'C', check: 'ran', detail: c.skipReason });
    for (const f of c.failures || []) report.failures.push({ scope: 'C', case: f.case, failures: f.failures });
  }
  if (b) {
    if (b.skipped) report.failures.push({ scope: 'B', check: 'ran', detail: b.skipReason });
    if (b.fatalError) report.failures.push({ scope: 'B', check: 'fatalError', detail: smoke.truncate(b.fatalError, 1200) });
    if (b.aborted) report.failures.push({ scope: 'B', check: 'aborted', detail: b.aborted });
    for (const f of b.failures || []) report.failures.push({ scope: 'B', check: f.check, detail: f.detail });
  }
}

async function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (e) {
    console.error('参数错误: ' + ((e && e.message) || e));
    console.log(USAGE);
    console.log('UPDATE_SMOKE_FAILED');
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(USAGE);
    return;
  }

  const exe = args.exe;
  const port = args.port;
  const keepTmp = args.keepTmp;
  const t0 = nowMs();
  const sourceVersion = readSourceAppVersion();
  const report = {
    ok: false,
    command: `node scripts/smoke-update.js --exe "${exe}" --port ${port}${keepTmp ? ' --keep-tmp' : ''}`,
    startedAt: new Date().toISOString(),
    durationMs: 0,
    exe,
    sourceVersion,
    currentVersion: sourceVersion || null,
    versions: null,
    mock: null,
    tmpDir: TMP_ROOT,
    keepTmp,
    cliIsolation: null,
    realDir: null,
    subcases: {},
    failures: [],
    cleanup: {},
    fatalError: null,
  };
  const finish = () => {
    report.durationMs = nowMs() - t0;
    if (report.failures.length > 0 || report.fatalError) report.ok = false;
    console.log(JSON.stringify(report, null, 2));
    console.log(report.ok ? 'UPDATE_SMOKE_OK' : 'UPDATE_SMOKE_FAILED');
    process.exitCode = report.ok ? 0 : 1;
  };

  if (!fs.existsSync(exe)) {
    report.fatalError = 'exe not found: ' + exe;
    report.failures.push({ scope: 'main', check: 'exeExists', detail: exe });
    finish();
    return;
  }

  let mockStarted = false;
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    fs.mkdirSync(TMP_ROOT, { recursive: true });
    const realBefore = snapshotRealDir();
    await startMockServer();
    mockStarted = true;
    report.mock = { apiBase: scenario.baseUrl, port: scenario.port, host: '127.0.0.1' };

    // ---- 子用例 A：--check-update CLI（含 mock 采用探测；若未采用回环 mock 则后续全部跳过） ----
    const cliLogMarker = smoke.captureLogMarker();
    const a = await runSubcaseA(exe, sourceVersion);
    const cliSlice = smoke.readHostLogSince(cliLogMarker, { maxLines: 200 });
    const cliNewLines = cliSlice.lines || [];
    const updatesDirEmpty = !fs.existsSync(UPDATES_DIR) || fs.readdirSync(UPDATES_DIR).length === 0;
    const cliIsolation = {
      hostLogUnchanged: !cliSlice.exists || cliNewLines.length === 0,
      hostLogNewLines: cliNewLines.slice(0, 5),
      noSettingFileWritten: !fs.existsSync(SETTING_FILE),
      noFilesInUpdatesDir: updatesDirEmpty,
      afterC: null,
    };
    report.cliIsolation = cliIsolation;
    const isoFail = (name, detail) => report.failures.push({ scope: 'cliIsolation', check: name, detail });
    if (!cliIsolation.hostLogUnchanged) isoFail('hostLogUnchanged', cliIsolation.hostLogNewLines);
    if (!cliIsolation.noSettingFileWritten) isoFail('noSettingFileWritten', SETTING_FILE);
    if (!cliIsolation.noFilesInUpdatesDir) isoFail('noFilesInUpdatesDir', fs.existsSync(UPDATES_DIR) ? fs.readdirSync(UPDATES_DIR) : []);

    const meta = a.meta || { mockHonored: false };
    if (meta.mockHonored && !meta.currentVersion && sourceVersion) meta.currentVersion = sourceVersion;
    if (meta.mockHonored && !meta.baseVersion && meta.currentVersion) {
      meta.baseVersion = bumpMinor(meta.currentVersion);
      if (!meta.lowerVersion) meta.lowerVersion = strictLowerSemver(meta.currentVersion);
    }

    // ---- 子用例 C：非回环 / 恶意 MIJING_UPDATE_API 拒绝 ----
    const c = await runSubcaseC(exe, meta);
    const cliSlice2 = smoke.readHostLogSince(cliLogMarker, { maxLines: 200 });
    const cliNewLines2 = (cliSlice2.lines || []).slice(cliNewLines.length);
    cliIsolation.afterC = { hostLogNewLines: cliNewLines2.slice(0, 5), ok: cliNewLines2.length === 0 };
    if (cliNewLines2.length > 0) isoFail('hostLogUnchangedAfterC', cliNewLines2.slice(0, 5));

    // ---- 子用例 B：in-host mock 端到端 ----
    let b;
    if (meta.mockHonored && meta.currentVersion && meta.baseVersion) {
      b = await runSubcaseB(exe, port, meta, realBefore);
    } else {
      b = {
        ok: false,
        skipped: true,
        skipReason: 'CLI 未证明采用回环 MIJING_UPDATE_API 或缺少 currentVersion，跳过 in-host mock 用例（避免疑似真实外联）',
      };
    }
    report.realDir = b.realDir || null;

    summarizeFailures(report, a, b, c);
    report.subcases = { A: a, B: b, C: c };
    report.currentVersion = meta.currentVersion || sourceVersion || null;
    report.versions = meta.baseVersion
      ? { current: meta.currentVersion, lower: meta.lowerVersion, base: meta.baseVersion, semverProbe: meta.semverProbeVersion, patches: meta.patchVersions }
      : null;
    report.ok = !report.fatalError && report.failures.length === 0 && a.ok === true && c.ok === true && b.ok === true;
  } catch (e) {
    report.fatalError = String((e && e.stack) || e);
    report.failures.push({ scope: 'main', check: 'unexpected', detail: smoke.truncate(report.fatalError, 1200) });
  } finally {
    if (mockStarted) {
      try {
        await stopMockServer();
        report.cleanup.stopMock = { ok: true };
      } catch (e) {
        report.cleanup.stopMock = { ok: false, error: String((e && e.message) || e) };
        report.failures.push({ scope: 'cleanup', check: 'stopMock', detail: report.cleanup.stopMock });
      }
    } else {
      report.cleanup.stopMock = { skipped: true };
    }
    if (!keepTmp) {
      try {
        fs.rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
      } catch (_e) { /* 由 tmpRemoved 判定 */ }
      report.cleanup.tmpRemoved = !fs.existsSync(TMP_ROOT);
      if (!report.cleanup.tmpRemoved) {
        report.cleanup.tmpDirRemaining = TMP_ROOT;
        report.failures.push({ scope: 'cleanup', check: 'tmpRemoved', detail: TMP_ROOT });
      }
    } else {
      report.cleanup.tmpRemoved = null;
      report.cleanup.tmpDirKept = TMP_ROOT;
    }
  }
  finish();
}

module.exports = {
  parseSemver,
  compareSemver,
  bumpMinor,
  bumpPatch,
  lowerSemver,
  strictLowerSemver,
  buildFakeMsi,
  makeSumsText,
  sha256Hex,
  startMockServer,
  stopMockServer,
  setupAvailableScenario,
  setupApiStatus,
  scenario,
  parseCliArgs,
  runSubcaseA,
  runSubcaseB,
  runSubcaseC,
  main,
};

if (require.main === module) {
  main().catch((e) => {
    console.log(JSON.stringify({ ok: false, fatalError: String((e && e.stack) || e) }, null, 2));
    console.log('UPDATE_SMOKE_FAILED');
    process.exitCode = 1;
  });
}
