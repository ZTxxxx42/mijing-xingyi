// 星轨 · 秘境星仪 — 壁纸层鼠标输入转发
//
// 壁纸窗口挂在桌面图标层（SHELLDLL_DefView）之下，收不到真实鼠标事件。
// 本模块在主进程以约 60Hz 轮询：
//   - screen.getCursorScreenPoint()（DIP，窗口铺满主屏原点 → 即页面 CSS 坐标）
//   - GetAsyncKeyState(VK_LBUTTON) 做左键边沿检测
//   - WindowFromPoint + GetAncestor(GA_ROOT) 判断光标下方确实是桌面层
// 然后把拖拽旋转 / 控制台点击拖动通过 webContents.sendInputEvent 转发给页面：
//   - 桌面空白处按住左键移动超过 3px：先补发 mouseDown（在越过阈值的位置），再发 mouseMove，松开 mouseUp
//   - 单次点按（无位移）不转发，避免误触
//   - 控制台可见且光标位于控制台面板 / 圆形按钮命中矩形内：转发 mouseDown/move/up（滑块、按钮可用）
//   - 控制台隐藏时不转发面板区域内的点击（该区域按桌面空白处理）
//   - 滚轮由全局钩子（uiohook-napi）触发 handleWheel()，仅当光标位于桌面层时转发
//   - 桌面空白处单次点按（未超过拖拽阈值）不转发给页面（忽略，不触发旋转 / 不误触控制台）
//
// 只在壁纸窗口 attached 期间运行；窗口销毁 / 退出 / reload 时由主进程调用 stop()/resetPanelState()。
'use strict';

const { screen } = require('electron');
const wallpaper = require('./wallpaper');

const POLL_INTERVAL_MS = 16; // ~60Hz
const DRAG_THRESHOLD_PX = 3; // 超过该位移才判定为拖拽旋转
const WHEEL_DELTA_PER_NOTCH = 120; // 一格滚轮的 DOM deltaY 幅度（OrbitControls: 0.95^(1.2) ≈ 6% 缩放）

function pointInRect(x, y, r) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function pointInRects(x, y, rects) {
  if (!Array.isArray(rects)) return false;
  for (const r of rects) {
    if (pointInRect(x, y, r)) return true;
  }
  return false;
}

function createInputForwarder({ getWindow, canPoll }) {
  let pollTimer = null;
  let polling = false;
  let prevDown = false;
  let lastCursor = { x: -1, y: -1, inside: false };
  let hover = false;
  let lastOverDesktop = null; // null = 尚未判定（start 后首个 tick 判定一次；仅用于状态上报）

  // 由 preload 上报的控制台状态
  let panel = {
    visible: false,
    collapsed: false,
    hitRects: [],
    hotRect: null,
  };

  // 左键状态机：idle | pending（按下尚未超过阈值） | drag（拖拽旋转中） | panel（控制台内交互中）
  let press = { mode: 'idle', startX: 0, startY: 0, lastX: 0, lastY: 0 };

  const stats = {
    ticks: 0,
    hoverEnters: 0,
    dragStarts: 0,
    dragMoves: 0,
    dragEnds: 0,
    clicksIgnored: 0,
    panelDowns: 0,
    panelMoves: 0,
    panelUps: 0,
    nonDesktopPresses: 0,
    wheelForwards: 0,
    wheelBlocked: 0,
    wheelPanel: 0,
    sendErrors: 0,
  };
  let lastWheel = null;
  let lastPressInfo = null;

  function send(win, event) {
    try {
      win.webContents.sendInputEvent(event);
      return true;
    } catch (err) {
      stats.sendErrors += 1;
      console.error('[input] sendInputEvent failed: ' + (err && err.message ? err.message : err));
      return false;
    }
  }

  function sendMouseDown(win, x, y) {
    return send(win, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  }

  function sendMouseMove(win, x, y) {
    return send(win, {
      type: 'mouseMove',
      x,
      y,
      button: 'left',
      modifiers: ['leftButtonDown'],
    });
  }

  function sendMouseUp(win, x, y) {
    return send(win, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  }

  function isDesktopAt(cursorDip) {
    try {
      const phys = screen.dipToScreenPoint(cursorDip);
      return wallpaper.desktopHitAt(phys.x, phys.y);
    } catch (err) {
      return { isDesktop: false, rootClass: '', error: err && err.message ? err.message : String(err) };
    }
  }

  function resetPress() {
    press = { mode: 'idle', startX: 0, startY: 0, lastX: 0, lastY: 0 };
  }

  function tick() {
    if (!canPoll || !canPoll()) return;
    const win = getWindow();
    if (!win || win.isDestroyed()) return;

    stats.ticks += 1;
    const cursor = screen.getCursorScreenPoint(); // DIP
    const bounds = screen.getPrimaryDisplay().bounds; // DIP，窗口位于 (bounds.x, bounds.y)
    const px = Math.round(cursor.x - bounds.x);
    const py = Math.round(cursor.y - bounds.y);
    const inside = px >= 0 && py >= 0 && px < bounds.width && py < bounds.height;
    lastCursor = { x: px, y: py, inside };

    // ---- 悬停热区（控制台浮现）----
    const hoverNow = inside && panel.hotRect ? pointInRect(px, py, panel.hotRect) : false;
    if (hoverNow !== hover) {
      hover = hoverNow;
      if (hover) stats.hoverEnters += 1;
      try {
        win.webContents.send('xg:hover', { inside: hover });
      } catch {
        // 窗口正在销毁，忽略
      }
    }

    // ---- 桌面层判定（每 tick 一次 WindowFromPoint；窗口内也用于按下判定）----
    const hit = inside ? isDesktopAt(cursor) : null;
    lastOverDesktop = !!(hit && hit.isDesktop);

    // ---- 左键边沿检测与转发 ----
    const down = wallpaper.isLeftButtonDown();
    const downEdge = down && !prevDown;
    const upEdge = !down && prevDown;
    prevDown = down;

    if (downEdge) {
      resetPress();
      if (!inside) {
        press.mode = 'none';
      } else {
        const pressHit = hit || isDesktopAt(cursor);
        lastPressInfo = {
          x: px,
          y: py,
          rootClass: pressHit.rootClass,
          isDesktop: pressHit.isDesktop,
          at: Date.now(),
        };
        if (!pressHit.isDesktop) {
          press.mode = 'none';
          stats.nonDesktopPresses += 1;
        } else if (panel.visible && pointInRects(px, py, panel.hitRects)) {
          press.mode = 'panel';
          press.startX = press.lastX = px;
          press.startY = press.lastY = py;
          sendMouseDown(win, px, py);
          stats.panelDowns += 1;
        } else {
          press.mode = 'pending';
          press.startX = px;
          press.startY = py;
        }
      }
    } else if (down) {
      if (press.mode === 'pending') {
        if (Math.hypot(px - press.startX, py - press.startY) > DRAG_THRESHOLD_PX) {
          press.mode = 'drag';
          press.lastX = px;
          press.lastY = py;
          sendMouseDown(win, px, py);
          sendMouseMove(win, px, py);
          stats.dragStarts += 1;
        }
      } else if (press.mode === 'drag') {
        if (px !== press.lastX || py !== press.lastY) {
          press.lastX = px;
          press.lastY = py;
          sendMouseMove(win, px, py);
          stats.dragMoves += 1;
        }
      } else if (press.mode === 'panel') {
        if (px !== press.lastX || py !== press.lastY) {
          press.lastX = px;
          press.lastY = py;
          sendMouseMove(win, px, py);
          stats.panelMoves += 1;
        }
      }
    } else if (upEdge) {
      if (press.mode === 'drag') {
        sendMouseUp(win, press.lastX, press.lastY);
        stats.dragEnds += 1;
      } else if (press.mode === 'panel') {
        sendMouseUp(win, press.lastX, press.lastY);
        stats.panelUps += 1;
      } else if (press.mode === 'pending') {
        // 单次点按（位移未超过阈值）：不转发给页面（忽略，避免误触）
        stats.clicksIgnored += 1;
      }
      resetPress();
    }
  }

  function start() {
    if (polling) return;
    polling = true;
    prevDown = wallpaper.isLeftButtonDown();
    lastOverDesktop = null;
    resetPress();
    pollTimer = setInterval(tick, POLL_INTERVAL_MS);
    console.log('[input] polling started (' + POLL_INTERVAL_MS + 'ms)');
  }

  function stop(reason) {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (polling) {
      polling = false;
      console.log('[input] polling stopped' + (reason ? ' (' + reason + ')' : ''));
    }
    resetPress();
    hover = false;
    lastOverDesktop = null;
  }

  /** reload / 新建窗口时清空 preload 上报的控制台状态。 */
  function resetPanelState() {
    panel = { visible: false, collapsed: false, hitRects: [], hotRect: null };
    hover = false;
    resetPress();
  }

  function updatePanelState(msg) {
    if (!msg || typeof msg !== 'object') return;
    const hitRects = [];
    if (Array.isArray(msg.hitRects)) {
      for (const r of msg.hitRects) {
        if (r && [r.x, r.y, r.w, r.h].every((v) => typeof v === 'number' && Number.isFinite(v))) {
          hitRects.push({ x: r.x, y: r.y, w: r.w, h: r.h });
        }
      }
    }
    let hotRect = null;
    if (msg.hotRect && [msg.hotRect.x, msg.hotRect.y, msg.hotRect.w, msg.hotRect.h].every((v) => typeof v === 'number' && Number.isFinite(v))) {
      const r = msg.hotRect;
      hotRect = { x: r.x, y: r.y, w: r.w, h: r.h };
    }
    panel = {
      visible: !!msg.visible,
      collapsed: !!msg.collapsed,
      hitRects: msg.visible ? hitRects : [],
      hotRect,
    };
  }

  /**
   * 全局滚轮事件入口（uiohook rotation：负 = 向上滚/远离用户 → 拉近；正 = 向下滚 → 拉远）。
   * 仅当光标位于桌面层时才转发；光标在控制台面板上时事件由面板接收（不会触发画布缩放）。
   */
  function handleWheel(rotation) {
    const win = getWindow();
    if (!canPoll || !canPoll() || !win || win.isDestroyed()) return;
    if (!rotation || !Number.isFinite(rotation)) return;

    const cursor = screen.getCursorScreenPoint();
    const bounds = screen.getPrimaryDisplay().bounds;
    const px = Math.round(cursor.x - bounds.x);
    const py = Math.round(cursor.y - bounds.y);
    if (px < 0 || py < 0 || px >= bounds.width || py >= bounds.height) {
      stats.wheelBlocked += 1;
      lastWheel = { blocked: 'outside', rotation };
      return;
    }
    if (press.mode === 'drag') {
      // 拖拽旋转过程中不缩放，避免与 OrbitControls 状态冲突
      stats.wheelBlocked += 1;
      lastWheel = { blocked: 'dragging', rotation };
      return;
    }
    const hit = isDesktopAt(cursor);
    if (!hit.isDesktop) {
      stats.wheelBlocked += 1;
      lastWheel = { blocked: 'non-desktop:' + (hit.rootClass || '?'), rotation };
      return;
    }
    const overPanel = panel.visible && pointInRects(px, py, panel.hitRects);
    // rotation 为“刻度”单位（一格 = 1）：向上滚（远离用户）为负 → 拉近；向下滚为正 → 拉远。
    // Windows 上 sendInputEvent 的 mouseWheel deltaY 与页面 WheelEvent.deltaY 符号相反
    // （实测：转发 -120 → 页面收到 deltaY=+120）；three.js OrbitControls：页面 deltaY<0 拉近、>0 拉远。
    // 故此处取负：向上滚 → 转发正数 → 页面 deltaY 为负 → 拉近。
    const deltaY = -Math.round(rotation * WHEEL_DELTA_PER_NOTCH);
    const ok = send(win, {
      type: 'mouseWheel',
      x: px,
      y: py,
      deltaX: 0,
      deltaY,
      canScroll: true,
    });
    if (ok) {
      stats.wheelForwards += 1;
      if (overPanel) {
        stats.wheelPanel += 1;
      } else {
        // isDesktop 为 true 且不在面板上：落在画布（#canvas-container）上，由 OrbitControls 缩放
      }
      lastWheel = { rotation, deltaY, x: px, y: py, rootClass: hit.rootClass, overPanel };
    }
  }

  function getState() {
    return {
      polling,
      intervalMs: POLL_INTERVAL_MS,
      dragThreshold: DRAG_THRESHOLD_PX,
      hover,
      overDesktop: lastOverDesktop,
      pressMode: press.mode,
      cursor: lastCursor,
      panel: {
        visible: panel.visible,
        collapsed: panel.collapsed,
        hitRects: panel.hitRects,
        hotRect: panel.hotRect,
      },
      stats: { ...stats },
      lastWheel,
      lastPress: lastPressInfo,
    };
  }

  return {
    start,
    stop,
    resetPanelState,
    updatePanelState,
    handleWheel,
    getState,
  };
}

module.exports = { createInputForwarder, POLL_INTERVAL_MS, DRAG_THRESHOLD_PX, WHEEL_DELTA_PER_NOTCH };
