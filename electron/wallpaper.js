// 星轨 · 秘境星仪 — Windows 桌面壁纸层挂载（koffi → user32.dll）
//
// 目标：把 Electron 窗口挂进「桌面图标背后」的壁纸层，实现类似 Wallpaper Engine 的
// 桌面壁纸效果：无边框、铺满主屏、不占任务栏、不进 Alt-Tab、不抢焦点，桌面图标
// 始终显示在其上方，桌面右键仍是系统菜单。
//
// 桌面结构差异（均在本模块内兼容）：
//   1) raised 结构（Win11 24H2+ 新版桌面，本机 10.0.26300 实测）：
//      Progman 带 WS_EX_NOREDIRECTIONBITMAP，SHELLDLL_DefView（图标层）与
//      WorkerW（壁纸层）都是 Progman 的直接子窗口；顶层不存在壁纸 WorkerW。
//      做法：窗口以 WS_CHILD + WS_EX_LAYERED 挂为 Progman 的子窗口，插到
//      SHELLDLL_DefView 正下方，再把 Progman 的子 WorkerW 压到最底。
//   2) 经典结构（Win10 / 早期 Win11）：Progman 收到 0x052C 后创建顶层 WorkerW，
//      位于含 SHELLDLL_DefView 的顶层窗口之后（Z 序下方）；窗口挂为该 WorkerW 子窗口。
//   3) 兜底：可见且铺满主屏的顶层 WorkerW；最后退到 Progman 自身。
//
// 注意：本模块只在主进程主线程调用；HWND/样式以物理像素、BigInt 指针处理。
'use strict';

// ---- Win32 常量 ----
const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;

const WS_POPUP = 0x80000000;
const WS_CHILD = 0x40000000;
const WS_VISIBLE = 0x10000000;
const WS_CLIPSIBLINGS = 0x04000000;
const WS_CLIPCHILDREN = 0x02000000;
const WS_MAXIMIZEBOX = 0x00010000;
const WS_MINIMIZEBOX = 0x00020000;
const WS_THICKFRAME = 0x00040000;
const WS_SYSMENU = 0x00080000;
const WS_CAPTION = 0x00c00000;
const WS_BORDER = 0x00800000;
const WS_DLGFRAME = 0x00400000;

const WS_EX_DLGMODALFRAME = 0x00000001;
const WS_EX_TRANSPARENT = 0x00000020;
const WS_EX_TOOLWINDOW = 0x00000080;
const WS_EX_WINDOWEDGE = 0x00000100;
const WS_EX_CLIENTEDGE = 0x00000200;
const WS_EX_LAYERED = 0x00080000;
const WS_EX_STATICEDGE = 0x00020000;
const WS_EX_APPWINDOW = 0x00040000;
const WS_EX_COMPOSITED = 0x02000000;
const WS_EX_NOACTIVATE = 0x08000000;
const WS_EX_NOREDIRECTIONBITMAP = 0x00200000;

const LWA_ALPHA = 0x2;

const HWND_TOP = 0n;
const HWND_BOTTOM = 1n;

const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const SWP_SHOWWINDOW = 0x0040;
const SWP_NOOWNERZORDER = 0x0200;

const SMTO_ABORTIFHUNG = 0x0002;
const SM_CXSCREEN = 0;
const SM_CYSCREEN = 1;

const GA_PARENT = 1;
const GA_ROOT = 2;

const GW_CHILD = 5;
const GW_HWNDNEXT = 2;

const SW_SHOWNOACTIVATE = 4;

const MSG_SPAWN_WORKERW = 0x052c;

// 最近一次 attach 的结果信息
let attachInfo = null;
// 懒加载的 koffi 绑定
let api = null;

function loadApi() {
  if (api) return api;

  ensureEnumProto();
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');

  const RECT = koffi.struct('XgRect', {
    left: 'int32_t',
    top: 'int32_t',
    right: 'int32_t',
    bottom: 'int32_t',
  });
  // 仅声明结构体名，供 GetWindowRect 出参使用
  void RECT;
  // POINT，供 WindowFromPoint（按值传参）使用
  koffi.struct('XgPoint', { x: 'int32_t', y: 'int32_t' });

  api = {
    GetShellWindow: user32.func('void * __stdcall GetShellWindow()'),
    FindWindowW: user32.func('void * __stdcall FindWindowW(str16 lpClassName, str16 lpWindowName)'),
    FindWindowExW: user32.func(
      'void * __stdcall FindWindowExW(void *hWndParent, void *hWndChildAfter, str16 lpszClass, str16 lpszWindow)'
    ),
    EnumWindows: user32.func('bool __stdcall EnumWindows(XgEnumWindowsProc *lpEnumFunc, intptr_t lParam)'),
    SendMessageTimeoutW: user32.func(
      'intptr_t __stdcall SendMessageTimeoutW(void *hWnd, uint32_t Msg, uintptr_t wParam, uintptr_t lParam, uint32_t fuFlags, uint32_t uTimeout, _Out_ uintptr_t *lpdwResult)'
    ),
    GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(void *hWnd, int32_t nIndex)'),
    SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(void *hWnd, int32_t nIndex, uintptr_t dwNewLong)'),
    GetParent: user32.func('void * __stdcall GetParent(void *hWnd)'),
    GetAncestor: user32.func('void * __stdcall GetAncestor(void *hwnd, uint32_t gaFlags)'),
    GetWindow: user32.func('void * __stdcall GetWindow(void *hWnd, uint32_t uCmd)'),
    SetParent: user32.func('void * __stdcall SetParent(void *hWndChild, void *hWndNewParent)'),
    SetWindowPos: user32.func(
      'bool __stdcall SetWindowPos(void *hWnd, void *hWndInsertAfter, int X, int Y, int cx, int cy, uint32_t uFlags)'
    ),
    GetWindowRect: user32.func('bool __stdcall GetWindowRect(void *hWnd, _Out_ XgRect *lpRect)'),
    ScreenToClient: user32.func('bool __stdcall ScreenToClient(void *hWnd, int32_t *lpPoint)'),
    GetSystemMetrics: user32.func('int __stdcall GetSystemMetrics(int nIndex)'),
    IsWindow: user32.func('bool __stdcall IsWindow(void *hWnd)'),
    IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(void *hWnd)'),
    SetLayeredWindowAttributes: user32.func(
      'bool __stdcall SetLayeredWindowAttributes(void *hWnd, uint32_t crKey, uint8_t bAlpha, uint32_t dwFlags)'
    ),
    GetLayeredWindowAttributes: user32.func(
      'bool __stdcall GetLayeredWindowAttributes(void *hWnd, uint32_t *pcrKey, uint8_t *pbAlpha, uint32_t *pdwFlags)'
    ),
    ShowWindow: user32.func('bool __stdcall ShowWindow(void *hWnd, int nCmdShow)'),
    GetClassNameW: user32.func('int __stdcall GetClassNameW(void *hWnd, uint16_t *lpClassName, int nMaxCount)'),
    GetAsyncKeyState: user32.func('int16_t __stdcall GetAsyncKeyState(int vKey)'),
    WindowFromPoint: user32.func('void * __stdcall WindowFromPoint(XgPoint pt)'),
  };
  return api;
}

// EnumWindows 回调原型（koffi 3：返回 bool，返回 false 停止枚举）
let enumProtoReady = false;
function ensureEnumProto() {
  if (enumProtoReady) return;
  const koffi = require('koffi');
  koffi.proto('bool __stdcall XgEnumWindowsProc(void *hwnd, intptr_t lParam)');
  enumProtoReady = true;
}

/** koffi 指针（BigInt / number / null）统一转 BigInt，0n 表示空句柄。 */
function toBig(h) {
  if (h === null || h === undefined) return 0n;
  return typeof h === 'bigint' ? h : BigInt(h);
}

/** koffi 传参：0n 用 null，其余用 BigInt 地址。 */
function ptr(v) {
  const b = toBig(v);
  return b ? b : null;
}

function hex(v) {
  return '0x' + toBig(v).toString(16);
}

/** 取 Electron BrowserWindow 的原生 HWND（物理像素句柄，非 DIP）。 */
function getHwnd(win) {
  const buf = win.getNativeWindowHandle();
  if (!buf || buf.length < 4) return 0n;
  return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
}

function getClassName(hwnd) {
  const a = loadApi();
  const buf = Buffer.alloc(256); // UTF-16，最多 128 字符
  const n = a.GetClassNameW(ptr(hwnd), buf, 128);
  if (!n) return '';
  return buf.toString('utf16le', 0, n * 2);
}

function getWindowRect(hwnd) {
  const a = loadApi();
  const r = {};
  if (!a.GetWindowRect(ptr(hwnd), r)) return null;
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.right - r.left,
    height: r.bottom - r.top,
  };
}

/** 32 位样式值（GWL_STYLE / GWL_EXSTYLE），无符号。 */
function getStyle(hwnd) {
  return Number(toBig(loadApi().GetWindowLongPtrW(ptr(hwnd), GWL_STYLE)) & 0xffffffffn) >>> 0;
}

function getExStyle(hwnd) {
  return Number(toBig(loadApi().GetWindowLongPtrW(ptr(hwnd), GWL_EXSTYLE)) & 0xffffffffn) >>> 0;
}

function setStyle(hwnd, value) {
  loadApi().SetWindowLongPtrW(ptr(hwnd), GWL_STYLE, BigInt(value >>> 0));
}

function setExStyle(hwnd, value) {
  loadApi().SetWindowLongPtrW(ptr(hwnd), GWL_EXSTYLE, BigInt(value >>> 0));
}

function getLayered(hwnd) {
  const a = loadApi();
  const key = Buffer.alloc(4);
  const alpha = Buffer.alloc(1);
  const flags = Buffer.alloc(4);
  const ok = a.GetLayeredWindowAttributes(ptr(hwnd), key, alpha, flags);
  return { ok: !!ok, alpha: alpha[0], flags: flags.readUInt32LE(0) };
}

function screenSize() {
  const a = loadApi();
  return { width: a.GetSystemMetrics(SM_CXSCREEN), height: a.GetSystemMetrics(SM_CYSCREEN) };
}

/** 两个矩形交叠面积是否 ≥ target 面积的 80%。 */
function coversAtLeast(r, target, ratio) {
  if (!r) return false;
  const x1 = Math.max(r.left, target.left);
  const y1 = Math.max(r.top, target.top);
  const x2 = Math.min(r.right, target.right);
  const y2 = Math.min(r.bottom, target.bottom);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const area = Math.max(1, target.width * target.height);
  return inter / area >= ratio;
}

/** 在 Progman 的直接子窗口中找全尺寸 WorkerW（≥80% 主屏交叠）。 */
function findProgmanWorkerW(progman, target) {
  const a = loadApi();
  let after = 0n;
  let fallback = 0n;
  for (let i = 0; i < 64; i++) {
    const w = toBig(a.FindWindowExW(ptr(progman), ptr(after), 'WorkerW', null));
    if (!w) break;
    if (a.IsWindowVisible(ptr(w))) {
      if (coversAtLeast(getWindowRect(w), target, 0.8)) return w;
      if (!fallback) fallback = w;
    }
    after = w;
  }
  return fallback;
}

/** 在 Progman 直接子窗口中找 SHELLDLL_DefView（图标层）。 */
function findDefView(progman) {
  const a = loadApi();
  return toBig(a.FindWindowExW(ptr(progman), null, 'SHELLDLL_DefView', null));
}

/** 轮询等待：ms 间隔检查 fn()，最多 attempts 次。 */
function waitFor(attempts, ms, fn) {
  for (let i = 0; i < attempts; i++) {
    const v = fn();
    if (v) return v;
    if (i < attempts - 1) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        // 同步短等待（attach 只在主线程调用一次，可接受）
      }
    }
  }
  return null;
}

/** 经典结构：找含 SHELLDLL_DefView 的顶层窗口，其 Z 序后方的顶层 WorkerW。 */
function findClassicWorkerW(target) {
  ensureEnumProto();
  const a = loadApi();
  let found = 0n;
  const cb = (h) => {
    try {
      const hw = toBig(h);
      if (!hw) return true;
      const def = toBig(a.FindWindowExW(ptr(hw), null, 'SHELLDLL_DefView', null));
      if (def) {
        const below = toBig(a.FindWindowExW(null, ptr(hw), 'WorkerW', null));
        if (below && a.IsWindowVisible(ptr(below)) && coversAtLeast(getWindowRect(below), target, 0.8)) {
          found = below;
          return false;
        }
      }
    } catch {
      // 回调内不抛异常
    }
    return true;
  };
  a.EnumWindows(cb, 0);
  return found;
}

/** 兜底：可见且铺满主屏的顶层 WorkerW。 */
function findTopWorkerW(target) {
  ensureEnumProto();
  const a = loadApi();
  let found = 0n;
  const cb = (h) => {
    try {
      const hw = toBig(h);
      if (!hw || !a.IsWindowVisible(ptr(hw))) return true;
      if (getClassName(hw) === 'WorkerW' && coversAtLeast(getWindowRect(hw), target, 0.8)) {
        found = hw;
        return false;
      }
    } catch {
      // 忽略
    }
    return true;
  };
  a.EnumWindows(cb, 0);
  return found;
}

/**
 * 查找桌面壁纸宿主。
 * @returns {{ raised: boolean, kind: string, progman: bigint, defView: bigint, workerw: bigint, host: bigint, target: object } | null}
 */
function findDesktopHost() {
  const a = loadApi();
  const scr = screenSize();
  const target = { left: 0, top: 0, right: scr.width, bottom: scr.height, width: scr.width, height: scr.height };

  // GetShellWindow() 优先（就是 Progman），FindWindowW 作后备
  let progman = toBig(a.GetShellWindow());
  if (!progman || !a.IsWindow(ptr(progman))) progman = toBig(a.FindWindowW('Progman', null));

  if (progman && a.IsWindow(ptr(progman))) {
    const raised = (getExStyle(progman) & WS_EX_NOREDIRECTIONBITMAP) !== 0;
    const defView = findDefView(progman);

    if (raised) {
      // raised：壁纸层是 Progman 的子 WorkerW。已存在时绝不发 0x052C（Explorer 会重建并销毁已挂窗口）。
      let shellWorkerW = findProgmanWorkerW(progman, target);
      if (!shellWorkerW) {
        try {
          const out = [0];
          a.SendMessageTimeoutW(ptr(progman), MSG_SPAWN_WORKERW, 0xdn, 0x1n, SMTO_ABORTIFHUNG, 1000, out);
        } catch {
          // 忽略，下面仍会尝试挂到 Progman
        }
        shellWorkerW = waitFor(10, 100, () => findProgmanWorkerW(progman, target));
      }
      if (defView || shellWorkerW) {
        return { raised: true, kind: 'raised-progman', progman, defView, workerw: shellWorkerW, host: progman, target };
      }
    } else {
      // 经典：先找现成的顶层 WorkerW；找不到才发一次 0x052C 并轮询
      let classic = findClassicWorkerW(target);
      if (!classic) {
        try {
          const out = [0];
          a.SendMessageTimeoutW(ptr(progman), MSG_SPAWN_WORKERW, 0xdn, 0x1n, SMTO_ABORTIFHUNG, 1000, out);
        } catch {
          // 忽略
        }
        classic = waitFor(10, 100, () => findClassicWorkerW(target));
      }
      if (classic) {
        return { raised: false, kind: 'classic-workerw', progman, defView, workerw: classic, host: classic, target };
      }
      const top = findTopWorkerW(target);
      if (top) return { raised: false, kind: 'top-workerw', progman, defView, workerw: top, host: top, target };
      const pr = getWindowRect(progman);
      if (pr && coversAtLeast(pr, target, 0.8)) {
        return { raised: false, kind: 'progman', progman, defView, workerw: 0n, host: progman, target };
      }
    }
  }
  return null;
}

/** raised 结构挂载：WS_CHILD + WS_EX_LAYERED，挂到 Progman（或 Progman 的子 WorkerW）。 */
function attachRaised(a, hwnd, host, opts) {
  const parentMode = opts && opts.parent === 'workerw' && host.workerw ? 'workerw' : 'progman';
  const parentHwnd = parentMode === 'workerw' ? host.workerw : host.progman;
  const prevStyle = getStyle(hwnd);
  const prevEx = getExStyle(hwnd);

  const style =
    ((prevStyle & ~(WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX)) | WS_CHILD) >>>
    0;
  const exStyle =
    ((prevEx &
      ~(
        WS_EX_DLGMODALFRAME |
        WS_EX_COMPOSITED |
        WS_EX_WINDOWEDGE |
        WS_EX_CLIENTEDGE |
        WS_EX_STATICEDGE |
        WS_EX_APPWINDOW |
        WS_EX_LAYERED |
        WS_EX_TRANSPARENT
      )) |
      WS_EX_TOOLWINDOW |
      WS_EX_NOACTIVATE |
      WS_EX_LAYERED) >>>
    0;

  setStyle(hwnd, style);
  setExStyle(hwnd, exStyle);
  // 必须放在 SetParent 之前
  a.SetLayeredWindowAttributes(ptr(hwnd), 0, 255, LWA_ALPHA);

  // 目标矩形（物理像素）：主屏矩形（默认），可由 opts.rect 覆盖
  const scr = host.target;
  const t =
    opts && opts.rect
      ? opts.rect
      : { left: scr.left, top: scr.top, width: scr.width, height: scr.height };

  // ScreenToClient(parent, 左上角)：子窗口坐标按父客户区解释
  const pt = Buffer.alloc(8);
  pt.writeInt32LE(t.left, 0);
  pt.writeInt32LE(t.top, 4);
  a.ScreenToClient(ptr(parentHwnd), pt);
  const x = pt.readInt32LE(0);
  const y = pt.readInt32LE(4);

  a.SetParent(ptr(hwnd), ptr(parentHwnd));

  if (parentMode === 'progman') {
    // 插到 SHELLDLL_DefView 正下方（Z 序：DefView → 本窗口 → WorkerW）
    const insertAfter = host.defView ? host.defView : HWND_TOP;
    a.SetWindowPos(
      ptr(hwnd),
      ptr(insertAfter),
      x,
      y,
      t.width,
      t.height,
      SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW
    );
    // 壁纸 WorkerW 压到最底
    if (host.workerw) {
      a.SetWindowPos(ptr(host.workerw), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
  } else {
    a.SetWindowPos(
      ptr(hwnd),
      HWND_TOP,
      x,
      y,
      t.width,
      t.height,
      SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW
    );
  }
  a.ShowWindow(ptr(hwnd), SW_SHOWNOACTIVATE);

  const parent = toBig(a.GetAncestor(ptr(hwnd), GA_PARENT));
  const layered = getLayered(hwnd);
  return {
    hostKind: host.kind + '/' + parentMode,
    parentMode,
    hostHwnd: hex(host.progman),
    windowHwnd: hex(hwnd),
    defView: hex(host.defView),
    workerw: hex(host.workerw),
    parent: hex(parent),
    parentClass: getClassName(parent),
    root: hex(toBig(a.GetAncestor(ptr(hwnd), GA_ROOT))),
    rootClass: getClassName(toBig(a.GetAncestor(ptr(hwnd), GA_ROOT))),
    rect: getWindowRect(hwnd),
    screen: screenSize(),
    prevStyle: '0x' + prevStyle.toString(16),
    prevExStyle: '0x' + prevEx.toString(16),
    style: '0x' + getStyle(hwnd).toString(16),
    exStyle: '0x' + getExStyle(hwnd).toString(16),
    layered: { ok: layered.ok, alpha: layered.alpha, flags: layered.flags },
    parentOk: parent === parentHwnd,
  };
}

/** 经典结构挂载：挂为 WorkerW（或 Progman）的 WS_CHILD 子窗口并置底。 */
function attachClassic(a, hwnd, host) {
  const prevStyle = getStyle(hwnd);
  const prevEx = getExStyle(hwnd);
  const style =
    ((prevStyle &
      ~(WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_BORDER | WS_DLGFRAME)) |
      WS_CHILD |
      WS_VISIBLE |
      WS_CLIPSIBLINGS |
      WS_CLIPCHILDREN) >>>
    0;
  const exStyle =
    ((prevEx &
      ~(WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE | WS_EX_DLGMODALFRAME)) |
      WS_EX_TOOLWINDOW |
      WS_EX_NOACTIVATE) >>>
    0;

  setStyle(hwnd, style);
  setExStyle(hwnd, exStyle);
  a.SetParent(ptr(hwnd), ptr(host.host));
  const scr = screenSize();
  a.SetWindowPos(
    ptr(hwnd),
    HWND_BOTTOM,
    0,
    0,
    scr.width,
    scr.height,
    SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW | SWP_NOOWNERZORDER
  );

  const parent = toBig(a.GetAncestor(ptr(hwnd), GA_PARENT));
  return {
    hostKind: host.kind,
    hostHwnd: hex(host.host),
    windowHwnd: hex(hwnd),
    parent: hex(parent),
    parentClass: getClassName(parent),
    root: hex(toBig(a.GetAncestor(ptr(hwnd), GA_ROOT))),
    rootClass: getClassName(toBig(a.GetAncestor(ptr(hwnd), GA_ROOT))),
    rect: getWindowRect(hwnd),
    screen: scr,
    prevStyle: '0x' + prevStyle.toString(16),
    prevExStyle: '0x' + prevEx.toString(16),
    style: '0x' + getStyle(hwnd).toString(16),
    exStyle: '0x' + getExStyle(hwnd).toString(16),
    parentOk: parent === host.host,
  };
}

/**
 * 把窗口挂到桌面壁纸层。调用前窗口应已 showInactive（不要 show/focus）。
 * @param {Electron.BrowserWindow} win
 * @param {{ parent?: 'progman' | 'workerw', rect?: object }} [opts]
 */
function attach(win, opts) {
  const a = loadApi();
  const hwnd = getHwnd(win);
  if (!hwnd) throw new Error('无法获取 Electron 窗口句柄');

  const host = findDesktopHost();
  if (!host) throw new Error('未找到桌面壁纸宿主窗口（Progman / WorkerW）');

  attachInfo = host.raised ? attachRaised(a, hwnd, host, opts || {}) : attachClassic(a, hwnd, host);
  return attachInfo;
}

/**
 * 自检：挂载状态是否仍然有效（供主进程定时调用，失效则重建窗口）。
 * @param {Electron.BrowserWindow} win
 */
function verify(win) {
  const a = loadApi();
  const reasons = [];
  let info = null;
  try {
    const hwnd = getHwnd(win);
    if (!hwnd || !a.IsWindow(ptr(hwnd))) return { ok: false, reasons: ['window-not-found'], info };

    let progman = toBig(a.GetShellWindow());
    if (!progman || !a.IsWindow(ptr(progman))) progman = toBig(a.FindWindowW('Progman', null));
    if (!progman || !a.IsWindow(ptr(progman))) return { ok: false, reasons: ['progman-not-found'], info };

    const mode = attachInfo ? attachInfo.parentMode || 'progman' : 'progman';
    const style = getStyle(hwnd);
    const exStyle = getExStyle(hwnd);
    const parent = toBig(a.GetAncestor(ptr(hwnd), GA_PARENT));
    const visible = !!a.IsWindowVisible(ptr(hwnd));
    const layered = getLayered(hwnd);
    const raised = (getExStyle(progman) & WS_EX_NOREDIRECTIONBITMAP) !== 0;

    // Z 序：从 Progman 子窗口链中取本窗口、DefView、WorkerW 的相对位置
    const defView = findDefView(progman);
    const workerw = findProgmanWorkerW(progman, screenSizeRect());
    let order = [];
    let cur = toBig(a.GetWindow(ptr(progman), GW_CHILD));
    for (let i = 0; cur && i < 256; i++) {
      order.push(cur);
      cur = toBig(a.GetWindow(ptr(cur), GW_HWNDNEXT));
    }
    const idx = (h) => (h ? order.indexOf(h) : -1);

    if (style & WS_CHILD) {
      if (!(exStyle & WS_EX_TOOLWINDOW)) reasons.push('missing-toolwindow');
      if (!(exStyle & WS_EX_NOACTIVATE)) reasons.push('missing-noactivate');
      if (raised) {
        if (mode === 'workerw') {
          if (getClassName(parent) !== 'WorkerW' || toBig(a.GetAncestor(ptr(parent), GA_PARENT)) !== progman) {
            reasons.push('parent-not-workerw');
          }
        } else if (parent !== progman) {
          reasons.push('parent-not-progman');
        }
        if (!(exStyle & WS_EX_LAYERED)) reasons.push('missing-layered');
        else if (!layered.ok || layered.alpha !== 255) reasons.push('layered-alpha');
        if (!visible) reasons.push('not-visible');
        if (mode !== 'workerw') {
          if (defView && idx(defView) > idx(hwnd)) reasons.push('under-defview');
          if (workerw && idx(workerw) !== -1 && idx(workerw) < idx(hwnd)) reasons.push('workerw-above');
        }
      } else {
        if (parent !== progman && getClassName(parent) !== 'WorkerW') reasons.push('parent-invalid');
      }
    } else {
      reasons.push('not-child');
    }

    info = {
      hwnd: hex(hwnd),
      className: getClassName(hwnd),
      raised,
      mode,
      progman: hex(progman),
      defView: hex(defView),
      workerw: hex(workerw),
      parent: hex(parent),
      parentClass: getClassName(parent),
      style: '0x' + style.toString(16),
      exStyle: '0x' + exStyle.toString(16),
      visible,
      layered: { ok: layered.ok, alpha: layered.alpha, flags: layered.flags },
      rect: getWindowRect(hwnd),
      screen: screenSize(),
      z: { index: idx(hwnd), defView: idx(defView), workerw: idx(workerw), count: order.length },
      attached: isAttached(),
    };
    return { ok: reasons.length === 0, reasons, info };
  } catch (err) {
    return { ok: false, reasons: ['exception: ' + (err && err.message ? err.message : err)], info };
  }
}

function screenSizeRect() {
  const scr = screenSize();
  return { left: 0, top: 0, right: scr.width, bottom: scr.height, width: scr.width, height: scr.height };
}

/**
 * 把窗口从壁纸层摘出，恢复为普通顶层窗口（Win32 层；主流程交互模式推荐直接销毁重建）。
 * @param {Electron.BrowserWindow} win
 * @param {{ style: number, exStyle: number }} [orig] 原始样式；缺省时按默认普通窗口恢复
 */
function detach(win, orig) {
  const a = loadApi();
  const hwnd = getHwnd(win);
  if (!hwnd) return false;

  const curStyle = getStyle(hwnd);
  const curEx = getExStyle(hwnd);
  const style = orig && typeof orig.style === 'number' ? orig.style : ((curStyle & ~WS_CHILD) | WS_POPUP) >>> 0;
  const exStyle =
    orig && typeof orig.exStyle === 'number'
      ? orig.exStyle
      : (curEx & ~(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED)) >>> 0;

  a.ShowWindow(ptr(hwnd), 0 /* SW_HIDE */);
  setStyle(hwnd, style);
  setExStyle(hwnd, exStyle);
  a.SetParent(ptr(hwnd), null);
  a.SetWindowPos(ptr(hwnd), null, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
  attachInfo = null;
  try {
    refreshDesktop();
  } catch {
    // 忽略
  }
  return toBig(a.GetAncestor(ptr(hwnd), GA_ROOT)) === hwnd;
}

/**
 * 触发桌面宿主重绘（Progman / SHELLDLL_DefView / 壁纸 WorkerW），
 * 用于壁纸窗口销毁或重建后立即擦掉最后一帧、恢复系统桌面显示。
 */
function refreshDesktop() {
  try {
    const a = loadApi();
    let progman = toBig(a.GetShellWindow());
    if (!progman || !a.IsWindow(ptr(progman))) progman = toBig(a.FindWindowW('Progman', null));
    if (!progman || !a.IsWindow(ptr(progman))) return false;
    const targets = [progman];
    const defView = findDefView(progman);
    if (defView) targets.push(defView);
    const workerw = findProgmanWorkerW(progman, screenSizeRect());
    if (workerw) targets.push(workerw);
    for (const h of targets) {
      try {
        koffiInvalidate(h);
      } catch {
        // 单个宿主失败不影响其余
      }
    }
    return true;
  } catch {
    return false;
  }
}

function koffiInvalidate(hwnd) {
  // 触发宿主重绘（InvalidateRect(hwnd, null, true)），避免残留最后帧
  const a = loadApi();
  if (!a.InvalidateRect) {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    a.InvalidateRect = user32.func('bool __stdcall InvalidateRect(void *hWnd, void *lpRect, bool bErase)');
    a.UpdateWindow = user32.func('bool __stdcall UpdateWindow(void *hWnd)');
  }
  a.InvalidateRect(ptr(hwnd), null, true);
  a.UpdateWindow(ptr(hwnd));
  return true;
}

/** 是否处于挂载状态。 */
function isAttached() {
  return !!attachInfo;
}

/** 最近一次 attach 的信息（null 表示未挂载）。 */
function getAttachInfo() {
  return attachInfo;
}

/** 读取窗口当前父/根/样式/矩形，用于诊断与验证。 */
function getWindowInfo(win) {
  const a = loadApi();
  const hwnd = getHwnd(win);
  if (!hwnd) return null;
  const parent = toBig(a.GetParent(ptr(hwnd)));
  const gaParent = toBig(a.GetAncestor(ptr(hwnd), GA_PARENT));
  const root = toBig(a.GetAncestor(ptr(hwnd), GA_ROOT));
  return {
    hwnd: hex(hwnd),
    className: getClassName(hwnd),
    parent: hex(parent),
    parentClass: getClassName(parent),
    gaParent: hex(gaParent),
    gaParentClass: getClassName(gaParent),
    root: hex(root),
    rootClass: getClassName(root),
    style: '0x' + getStyle(hwnd).toString(16),
    exStyle: '0x' + getExStyle(hwnd).toString(16),
    visible: !!a.IsWindowVisible(ptr(hwnd)),
    rect: getWindowRect(hwnd),
    screen: screenSize(),
    attached: isAttached(),
  };
}

// ---- 输入转发辅助（主进程 60Hz 轮询 / 滚轮钩子调用）----

const VK_LBUTTON = 0x01;

/** 物理左键当前是否按下（GetAsyncKeyState 返回 SHORT，最高位为 1 表示按下）。 */
function isLeftButtonDown() {
  try {
    const v = loadApi().GetAsyncKeyState(VK_LBUTTON);
    return (Number(v) & 0x8000) !== 0;
  } catch {
    return false;
  }
}

/**
 * 判断物理屏幕坐标 (x, y) 处最上层窗口的根窗口是否为桌面（Progman / WorkerW）。
 * 仅当光标确实位于桌面层（而非任务栏、其它应用窗口、右键菜单）时才转发输入，
 * 避免用户在浏览器/终端里拖拽或滚轮时误操作壁纸。
 * @param {number} xPhysical 物理像素 X
 * @param {number} yPhysical 物理像素 Y
 */
function desktopHitAt(xPhysical, yPhysical) {
  try {
    const a = loadApi();
    const hwnd = toBig(a.WindowFromPoint({ x: Math.round(xPhysical), y: Math.round(yPhysical) }));
    if (!hwnd) return { hwnd: '0x0', root: '0x0', rootClass: '', isDesktop: false };
    const root = toBig(a.GetAncestor(ptr(hwnd), GA_ROOT));
    const rootClass = getClassName(root);
    return {
      hwnd: hex(hwnd),
      root: hex(root),
      rootClass,
      isDesktop: rootClass === 'Progman' || rootClass === 'WorkerW',
    };
  } catch (err) {
    return {
      hwnd: '0x0',
      root: '0x0',
      rootClass: '',
      isDesktop: false,
      error: err && err.message ? err.message : String(err),
    };
  }
}

module.exports = {
  attach,
  detach,
  refreshDesktop,
  verify,
  isAttached,
  getAttachInfo,
  getWindowInfo,
  isLeftButtonDown,
  desktopHitAt,
  // 供测试/诊断使用
  findDesktopHost,
  getHwnd,
  getClassName,
  getWindowRect,
};
