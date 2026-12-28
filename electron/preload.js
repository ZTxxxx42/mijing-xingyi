// 星轨 · 秘境星仪 — 壁纸窗口 preload（sandbox:true、contextIsolation:true）
//
// 只做三件事，不改 app/index.html 的原有逻辑：
//   1. 把控制区（#control-panel 的父级容器）固定到主屏右下角、按任务栏位置留出边距，并放大面板宽度；
//   2. 控制台显示状态机：启动后完整可见 → 约 4 秒自动淡化消失（opacity 0.7s 过渡，不 display:none）→
//      光标进入右下热区缓慢浮现 → 离开 1.8s 后淡化消失；按住/拖动滑块期间保持显示；
//   3. 把控制台可见性、命中矩形（面板/圆形按钮）与右下热区矩形通过 IPC 上报给主进程，
//      由主进程的输入转发器（electron/input.js）决定是否把鼠标事件转发到页面。
'use strict';

const { ipcRenderer } = require('electron');

const AUTO_HIDE_DELAY_MS = 4000; // 壁纸窗口挂载可见后自动淡化倒计时
const AUTO_HIDE_FALLBACK_MS = 5200; // 未收到挂载通知时（window load 起）的兜底倒计时
const LEAVE_HIDE_DELAY_MS = 1800; // 光标离开热区后延迟隐藏
const HOLD_SAFETY_MS = 10000; // 按住状态安全超时（避免丢失 pointerup 后永久显示）
const HOT_PADDING = 48; // 热区在控制台外扩的像素
const EDGE_MARGIN = 16; // 控制台距工作区边缘的像素

// ---- 运行环境（主屏 bounds / workArea，DIP）----
let bounds = { x: 0, y: 0, width: 0, height: 0 };
let workArea = { x: 0, y: 0, width: 0, height: 0 };
try {
  const env = ipcRenderer.sendSync('xg:env');
  if (env && env.bounds) bounds = env.bounds;
  if (env && env.workArea) workArea = env.workArea;
} catch (err) {
  // 忽略：退回默认边距
}

// 任务栏在底部/右侧时，工作区比屏幕小：把控制台放在工作区内
const rightInset = Math.max(0, bounds.x + bounds.width - (workArea.x + workArea.width));
const bottomInset = Math.max(0, bounds.y + bounds.height - (workArea.y + workArea.height));
const xgRight = Math.round(EDGE_MARGIN + rightInset);
const xgBottom = Math.round(EDGE_MARGIN + bottomInset);

// 页面坐标中的工作区右下边界（用于把热区裁到可见工作区内，避免悬停任务栏托盘误触发）
function workBoundsInPage(vw, vh) {
  const r = workArea.width ? Math.min(vw, workArea.x + workArea.width - bounds.x) : vw;
  const b = workArea.height ? Math.min(vh, workArea.y + workArea.height - bounds.y) : vh;
  return { right: r, bottom: b };
}

const CSS_TEXT = `
.xg-console {
  position: fixed !important;
  right: var(--xg-right, ${xgRight}px) !important;
  bottom: var(--xg-bottom, ${xgBottom}px) !important;
  left: auto !important;
  top: auto !important;
  z-index: 40 !important;
  transform-origin: bottom right !important;
  opacity: 1;
  visibility: visible;
  transition: opacity 0.7s cubic-bezier(0.16, 1, 0.3, 1),
              transform 0.7s cubic-bezier(0.16, 1, 0.3, 1),
              visibility 0.7s !important;
  will-change: opacity, transform;
}
.xg-console.xg-console-hidden {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  transform: translateY(10px) scale(0.97) !important;
}
.xg-console #control-panel {
  width: 372px !important;
  max-width: calc(100vw - ${EDGE_MARGIN * 2}px) !important;
  max-height: calc(100vh - var(--xg-bottom, ${xgBottom}px) - 76px) !important;
}
.xg-console #btn-toggle-ui {
  width: 44px !important;
  height: 44px !important;
}
`;

// ---- DOM 引用与状态 ----
let wrapper = null;
let panel = null;
let btn = null;

let visible = true;
let hoverInside = false;
let held = false;
let hideTimer = null;
let holdTimer = null;
let autoHideTimer = null;
let autoHideDone = false;
let measureTimer = null;

let lastKey = '';
let lastSent = { visible: true, collapsed: false, hitRects: [], hotRect: null };

function log(msg) {
  try {
    console.log('[xg-console] ' + msg);
  } catch {
    // 忽略
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function injectStyle() {
  if (document.getElementById('xg-console-style')) return;
  const style = document.createElement('style');
  style.id = 'xg-console-style';
  style.textContent = CSS_TEXT;
  (document.head || document.documentElement).appendChild(style);
  const root = document.documentElement;
  root.style.setProperty('--xg-right', xgRight + 'px');
  root.style.setProperty('--xg-bottom', xgBottom + 'px');
}

/** 用 offsetWidth/offsetHeight + 固定锚点计算布局矩形（不受 wrapper 显隐 transform 影响）。 */
function computeRects() {
  if (!wrapper || !btn) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bw = btn.offsetWidth;
  const bh = btn.offsetHeight;
  if (!bw || !bh) return null;

  const btnRect = {
    x: Math.round(vw - xgRight - bw),
    y: Math.round(vh - xgBottom - bh),
    w: Math.round(bw),
    h: Math.round(bh),
  };

  const collapsed = !!(panel && panel.classList.contains('panel-hidden'));
  let panelRect = null;
  if (panel && !collapsed) {
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;
    if (pw > 0 && ph > 0) {
      let gap = 12;
      try {
        const g = parseFloat(getComputedStyle(wrapper).rowGap);
        if (Number.isFinite(g)) gap = g;
      } catch {
        // 忽略
      }
      panelRect = {
        x: Math.round(vw - xgRight - pw),
        y: Math.round(btnRect.y - gap - ph),
        w: Math.round(pw),
        h: Math.round(ph),
      };
    }
  }

  // 命中矩形：仅控制台可见时有效（隐藏后不转发面板点击）
  const hitRects = [];
  if (visible) {
    if (panelRect) hitRects.push(panelRect);
    hitRects.push(btnRect);
  }

  // 热区：面板（未折叠时）与圆形按钮的并集外扩 HOT_PADDING，裁到工作区内
  let sx = btnRect.x;
  let sy = btnRect.y;
  let sw = btnRect.w;
  let sh = btnRect.h;
  if (panelRect) {
    const x1 = Math.min(panelRect.x, btnRect.x);
    const y1 = Math.min(panelRect.y, btnRect.y);
    const x2 = Math.max(panelRect.x + panelRect.w, btnRect.x + btnRect.w);
    const y2 = Math.max(panelRect.y + panelRect.h, btnRect.y + btnRect.h);
    sx = x1;
    sy = y1;
    sw = x2 - x1;
    sh = y2 - y1;
  }
  const wb = workBoundsInPage(vw, vh);
  const maxX = wb.right;
  const maxY = wb.bottom;
  const hx1 = clamp(sx - HOT_PADDING, 0, maxX);
  const hy1 = clamp(sy - HOT_PADDING, 0, maxY);
  const hx2 = clamp(sx + sw + HOT_PADDING, 0, maxX);
  const hy2 = clamp(sy + sh + HOT_PADDING, 0, maxY);
  const hotRect = {
    x: Math.round(hx1),
    y: Math.round(hy1),
    w: Math.round(hx2 - hx1),
    h: Math.round(hy2 - hy1),
  };

  return { collapsed, hitRects, hotRect };
}

function report() {
  try {
    ipcRenderer.send('xg:state', {
      visible,
      collapsed: lastSent.collapsed,
      hitRects: lastSent.hitRects,
      hotRect: lastSent.hotRect,
      page: { w: window.innerWidth, h: window.innerHeight },
    });
  } catch {
    // 忽略
  }
}

function measureNow() {
  const r = computeRects();
  if (!r) return;
  lastSent = { visible, collapsed: r.collapsed, hitRects: r.hitRects, hotRect: r.hotRect };
  const key = JSON.stringify(lastSent);
  if (key === lastKey) return;
  lastKey = key;
  report();
}

function scheduleMeasure() {
  if (measureTimer) return;
  measureTimer = setTimeout(() => {
    measureTimer = null;
    measureNow();
  }, 40);
}

// ---- 显示状态机 ----

function clearHideTimer() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function clearHoldTimer() {
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
}

function show(reason) {
  clearHideTimer();
  if (visible) return;
  visible = true;
  if (wrapper) wrapper.classList.remove('xg-console-hidden');
  log('show ' + JSON.stringify({ reason, hoverInside, held }));
  measureNow();
}

function hide(reason) {
  clearHideTimer();
  if (!visible) return;
  visible = false;
  if (wrapper) wrapper.classList.add('xg-console-hidden');
  log('hide ' + JSON.stringify({ reason, hoverInside, held }));
  measureNow();
}

function scheduleHide(delay, reason) {
  if (held || hoverInside) return;
  clearHideTimer();
  hideTimer = setTimeout(() => {
    hideTimer = null;
    if (!held && !hoverInside) hide(reason);
  }, delay);
}

function cancelAutoHide(reason) {
  if (autoHideDone && !autoHideTimer) return;
  if (autoHideTimer) {
    clearTimeout(autoHideTimer);
    autoHideTimer = null;
  }
  if (!autoHideDone) {
    autoHideDone = true;
    log('auto-hide cancelled by ' + reason);
  }
}

function armAutoHide(delay, from) {
  if (autoHideDone) return;
  if (autoHideTimer) {
    clearTimeout(autoHideTimer);
    autoHideTimer = null;
  }
  autoHideTimer = setTimeout(() => {
    autoHideTimer = null;
    autoHideDone = true;
    if (!held && !hoverInside) {
      hide('auto');
    } else {
      log('auto-hide skipped ' + JSON.stringify({ hoverInside, held }));
    }
  }, delay);
  log('auto-hide armed ' + delay + 'ms (' + from + ')');
}

function releaseHold(reason) {
  if (!held) return;
  held = false;
  clearHoldTimer();
  if (!hoverInside) scheduleHide(LEAVE_HIDE_DELAY_MS, reason);
}

function setup() {
  injectStyle();

  panel = document.getElementById('control-panel');
  btn = document.getElementById('btn-toggle-ui');
  wrapper = panel ? panel.parentElement : null;
  if (!wrapper || !btn) {
    log('control panel not found (dom ready)');
    return;
  }

  wrapper.classList.add('xg-console');
  log(
    'ready ' +
      JSON.stringify({
        xgRight,
        xgBottom,
        bounds,
        workArea,
        viewport: [window.innerWidth, window.innerHeight],
      })
  );

  // 面板折叠（#btn-toggle-ui 切 .panel-hidden）或窗口尺寸变化时重新测量
  try {
    const mo = new MutationObserver(() => scheduleMeasure());
    mo.observe(panel, { attributes: true, attributeFilter: ['class'] });
  } catch {
    // 忽略
  }
  try {
    const ro = new ResizeObserver(() => scheduleMeasure());
    ro.observe(panel);
    ro.observe(btn);
    ro.observe(wrapper);
  } catch {
    // 忽略
  }
  window.addEventListener('resize', scheduleMeasure);

  // 按住/拖动控制台期间保持显示（真实 DOM pointer 事件来自主进程转发的 sendInputEvent）
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!visible || !wrapper) return;
      const t = e.target;
      if (!(t instanceof Node) || !wrapper.contains(t)) return;
      held = true;
      clearHideTimer();
      cancelAutoHide('press');
      show('press');
      clearHoldTimer();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        held = false;
        if (!hoverInside) scheduleHide(LEAVE_HIDE_DELAY_MS, 'hold-timeout');
      }, HOLD_SAFETY_MS);
    },
    true
  );
  window.addEventListener('pointerup', () => releaseHold('release'), true);
  window.addEventListener('pointercancel', () => releaseHold('cancel'), true);
  window.addEventListener('blur', () => releaseHold('blur'), true);

  measureNow();

  if (document.readyState === 'complete') {
    armAutoHide(AUTO_HIDE_FALLBACK_MS, 'load-fallback');
  }
}

// 悬停热区通知（主进程轮询光标，进入/离开热区时发来）
ipcRenderer.on('xg:hover', (_event, msg) => {
  const inside = !!(msg && msg.inside);
  if (inside) {
    clearHideTimer();
    hoverInside = true;
    cancelAutoHide('hover');
    show('hover');
  } else {
    hoverInside = false;
    if (!held) scheduleHide(LEAVE_HIDE_DELAY_MS, 'leave');
  }
});

// 主进程在壁纸窗口成功挂载到桌面层（或 reload 完成且已挂载）后通知：从此刻起完整可见约 4 秒再淡化
ipcRenderer.on('xg:shown', () => {
  armAutoHide(AUTO_HIDE_DELAY_MS, 'attached');
});

window.addEventListener('load', () => {
  measureNow();
  armAutoHide(AUTO_HIDE_FALLBACK_MS, 'load-fallback');
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setup, { once: true });
} else {
  setup();
}
