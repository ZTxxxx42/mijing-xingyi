// 秘境星仪 — 壁纸页面预加载脚本（宿主通过 AddScriptToExecuteOnDocumentCreatedAsync 注入）
//
// 逐行移植自 electron/preload.js，只把 IPC 换成 window.chrome.webview：
//   1. 把控制区（#control-panel 的父级容器）固定到主屏右下角、按任务栏位置留出边距，并放大面板宽度；
//   2. 控制台显示状态机：启动后完整可见 → 约 4 秒自动淡化消失（opacity 0.7s 过渡，不 display:none）→
//      光标进入右下热区缓慢浮现 → 离开 1.8s 后淡化消失；按住/拖动滑块期间保持显示；
//   3. 把控制台可见性、命中矩形（面板/圆形按钮）与右下热区矩形通过 postMessage 上报给宿主，
//      由宿主的输入转发器（InputForwarder）决定是否把鼠标事件转发到页面；
//   4. 宿主状态桥：接收 cursorSetting / fullscreenApp 并同步到控制台按钮、html.mj-fullscreen-app、
//      window.__MJ_HOST__ 与自定义事件；宿主模式下拦截 #btn-cursor 点击并上报 setCursor；
//   5. 更新状态桥：接收 updateStatus 快照，写入 window.__MJ_HOST__.update 并派发 mj-update-status 事件，
//      页面据此渲染控制台更新区（只转发状态，不发起任何网络请求）。
'use strict';

(function () {
  // ---- 宿主注入的运行环境（物理像素，主屏）----
  var env = window.__XG_ENV__ || {};
  var bounds = env.bounds || { x: 0, y: 0, width: 0, height: 0 };
  var workArea = env.workArea || { x: 0, y: 0, width: 0, height: 0 };

  var AUTO_HIDE_DELAY_MS = 4000; // 壁纸窗口挂载可见后自动淡化倒计时
  var AUTO_HIDE_FALLBACK_MS = 5200; // 未收到挂载通知时（window load 起）的兜底倒计时
  var LEAVE_HIDE_DELAY_MS = 1800; // 光标离开热区后延迟隐藏
  var HOLD_SAFETY_MS = 10000; // 按住状态安全超时（避免丢失 pointerup 后永久显示）
  var HOT_PADDING = 48; // 热区在控制台外扩的像素
  var EDGE_MARGIN = 16; // 控制台距工作区边缘的像素
  var MEASURE_THROTTLE_MS = 40;

  // 物理像素 → CSS 像素比例（窗口铺满主屏：物理宽 / 视口 CSS 宽，等价 DPR）
  function cssScale() {
    try {
      if (bounds && bounds.width > 0 && window.innerWidth > 0) {
        return bounds.width / window.innerWidth;
      }
    } catch (err) {
      // 忽略
    }
    return 1;
  }

  // 任务栏在底部/右侧时，工作区比屏幕小：把控制台放在工作区内（换算到 CSS px）
  var xgRight = EDGE_MARGIN;
  var xgBottom = EDGE_MARGIN;

  function recomputeInsets() {
    var scale = cssScale();
    if (!(scale > 0) || !isFinite(scale)) scale = 1;
    var rightInset = Math.max(0, (bounds.x + bounds.width) - (workArea.x + workArea.width));
    var bottomInset = Math.max(0, (bounds.y + bounds.height) - (workArea.y + workArea.height));
    xgRight = Math.round(EDGE_MARGIN + rightInset / scale);
    xgBottom = Math.round(EDGE_MARGIN + bottomInset / scale);
  }
  recomputeInsets();

  // 页面坐标中的工作区右下边界（用于把热区裁到可见工作区内，避免悬停任务栏托盘误触发）
  function workBoundsInPage(vw, vh) {
    var scale = cssScale();
    if (!(scale > 0) || !isFinite(scale)) scale = 1;
    var r = workArea.width ? Math.min(vw, (workArea.x + workArea.width - bounds.x) / scale) : vw;
    var b = workArea.height ? Math.min(vh, (workArea.y + workArea.height - bounds.y) / scale) : vh;
    return { right: r, bottom: b };
  }

  function buildCssText() {
    return '' +
      '.xg-console {\n' +
      '  position: fixed !important;\n' +
      '  right: var(--xg-right, ' + xgRight + 'px) !important;\n' +
      '  bottom: var(--xg-bottom, ' + xgBottom + 'px) !important;\n' +
      '  left: auto !important;\n' +
      '  top: auto !important;\n' +
      '  z-index: 40 !important;\n' +
      '  transform-origin: bottom right !important;\n' +
      '  opacity: 1;\n' +
      '  visibility: visible;\n' +
      '  transition: opacity 0.7s cubic-bezier(0.16, 1, 0.3, 1),\n' +
      '              transform 0.7s cubic-bezier(0.16, 1, 0.3, 1),\n' +
      '              visibility 0.7s !important;\n' +
      '  will-change: opacity, transform;\n' +
      '}\n' +
      '.xg-console.xg-console-hidden {\n' +
      '  opacity: 0 !important;\n' +
      '  visibility: hidden !important;\n' +
      '  pointer-events: none !important;\n' +
      '  transform: translateY(10px) scale(0.97) !important;\n' +
      '}\n' +
      '.xg-console #control-panel {\n' +
      '  width: 372px !important;\n' +
      '  max-width: calc(100vw - ' + (EDGE_MARGIN * 2) + 'px) !important;\n' +
      '  max-height: calc(100vh - var(--xg-bottom, ' + xgBottom + 'px) - 76px) !important;\n' +
      '}\n' +
      '.xg-console #btn-toggle-ui {\n' +
      '  width: 44px !important;\n' +
      '  height: 44px !important;\n' +
      '}\n';
  }

  // ---- 与宿主的消息通道（window.chrome.webview）----
  var host = null;
  var pending = [];
  var hostRetryTimer = null;

  function post(obj) {
    if (host) {
      try {
        host.postMessage(obj);
      } catch (err) {
        // 忽略
      }
    } else {
      pending.push(obj);
      if (pending.length > 32) pending.shift();
    }
  }

  function bindHost() {
    if (host) return true;
    try {
      var w = window.chrome && window.chrome.webview;
      if (!w || typeof w.postMessage !== 'function' || typeof w.addEventListener !== 'function') return false;
      host = w;
      host.addEventListener('message', function (ev) {
        handleHostMessage(ev ? ev.data : null);
      });
      var queued = pending;
      pending = [];
      for (var i = 0; i < queued.length; i++) {
        try { host.postMessage(queued[i]); } catch (err) { /* 忽略 */ }
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  function ensureHostBound() {
    if (bindHost()) {
      if (hostRetryTimer) {
        clearInterval(hostRetryTimer);
        hostRetryTimer = null;
      }
      return true;
    }
    if (!hostRetryTimer) {
      hostRetryTimer = setInterval(function () {
        bindHost();
        if (host && hostRetryTimer) {
          clearInterval(hostRetryTimer);
          hostRetryTimer = null;
        }
      }, 50);
    }
    return false;
  }

  // ---- 宿主交互状态（与页面共享：window.__MJ_HOST__ / 自定义事件）----
  // 宿主默认开启自定义光标（CursorManager 无持久化设置时默认启用），收到 cursorSetting 后以宿主为准
  var hostCursorEnabled = true;
  var hostFullscreenApp = false;
  var hostUpdate = null;
  var cursorClickBound = false;

  // 事件派发到 window（页面通过监听 mj-cursor-setting / mj-fullscreen-state / mj-update-status 响应）
  function emit(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (err) {
      // 忽略
    }
  }

  // 把宿主交互状态同步到 window.__MJ_HOST__（复用已有对象，避免覆盖页面写入的其他字段）
  function publishHostState() {
    try {
      var s = window.__MJ_HOST__;
      if (!s || typeof s !== 'object') {
        s = {};
        window.__MJ_HOST__ = s;
      }
      s.cursorEnabled = !!hostCursorEnabled;
      s.fullscreenApp = !!hostFullscreenApp;
      s.update = hostUpdate;
    } catch (err) {
      // 忽略
    }
  }
  publishHostState();

  function isHostMode() {
    try {
      var w = window.chrome && window.chrome.webview;
      return !!(w && typeof w.postMessage === 'function');
    } catch (err) {
      return false;
    }
  }

  // 同步控制台「自定义光标」按钮状态（元素可能尚未渲染，存在时才同步）
  function syncCursorButton() {
    try {
      var b = document.getElementById('btn-cursor');
      if (!b) return;
      if (b.classList) b.classList.toggle('active', !!hostCursorEnabled);
      b.setAttribute('aria-pressed', hostCursorEnabled ? 'true' : 'false');
    } catch (err) {
      // 忽略
    }
  }

  // 统一更新自定义光标开关：变量 / __MJ_HOST__ / 按钮 / 事件
  // alwaysEmit=true 时即使值未变化也派发（宿主回发 cursorSetting 校正时使用）
  function setHostCursorEnabled(enabled, alwaysEmit) {
    enabled = !!enabled;
    var changed = enabled !== hostCursorEnabled;
    hostCursorEnabled = enabled;
    publishHostState();
    syncCursorButton();
    if (alwaysEmit || changed) emit('mj-cursor-setting', { enabled: enabled });
  }

  // 宿主全屏应用状态：切换 html.mj-fullscreen-app 供 fx.js 暂停高耗特效
  function applyFullscreenApp(active) {
    active = !!active;
    hostFullscreenApp = active;
    publishHostState();
    try {
      var root = document.documentElement;
      if (root && root.classList) root.classList.toggle('mj-fullscreen-app', active);
    } catch (err) {
      // 忽略
    }
    emit('mj-fullscreen-state', { active: active });
  }

  // 控制台「自定义光标」开关：仅宿主模式下由页面直接拦截并上报宿主
  // 用文档级捕获委托，无需等待按钮渲染；setup 时绑定一次
  function bindCursorClick() {
    if (cursorClickBound) return;
    cursorClickBound = true;
    document.addEventListener(
      'click',
      function (e) {
        if (!isHostMode()) return;
        var t = e.target;
        var cursorBtn = t && typeof t.closest === 'function' ? t.closest('#btn-cursor') : null;
        if (!cursorBtn) return;
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        var next = !hostCursorEnabled;
        // 乐观更新按钮与变量，宿主随后回发 cursorSetting 校正
        setHostCursorEnabled(next, false);
        log('cursor toggle -> ' + (next ? 'on' : 'off'));
        post({ type: 'setCursor', enabled: next });
      },
      true
    );
  }

  // ---- DOM 引用与状态 ----
  var wrapper = null;
  var panel = null;
  var btn = null;

  var visible = true;
  var hoverInside = false;
  var held = false;
  var hideTimer = null;
  var holdTimer = null;
  var autoHideTimer = null;
  var autoHideDone = false;
  var measureTimer = null;

  var lastKey = '';
  var lastSent = { visible: true, collapsed: false, hitRects: [], hotRect: null };

  // 状态机日志仅输出到开发者控制台（CDP 仍可观测），不再上报宿主，避免 host.log 噪音增长
  function log(msg) {
    try {
      console.debug('[xg-console] ' + msg);
    } catch (err) {
      // 忽略
    }
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function applyInsetsToStyle() {
    try {
      var root = document.documentElement;
      if (!root || !root.style) return;
      root.style.setProperty('--xg-right', xgRight + 'px');
      root.style.setProperty('--xg-bottom', xgBottom + 'px');
    } catch (err) {
      // 忽略
    }
  }

  function injectStyle() {
    var existing = document.getElementById('xg-console-style');
    if (existing) {
      existing.textContent = buildCssText();
      applyInsetsToStyle();
      return;
    }
    try {
      var style = document.createElement('style');
      style.id = 'xg-console-style';
      style.textContent = buildCssText();
      (document.head || document.documentElement).appendChild(style);
    } catch (err) {
      // 忽略
    }
    applyInsetsToStyle();
  }

  /** 首次引导卡片可见时的命中矩形（按自身可见 class 独立计算，不依赖控制台）。 */
  function computeGuideRects() {
    var rects = [];
    var guide = document.getElementById('mj-onboard');
    if (guide && guide.classList.contains('mj-onboard-visible')) {
      var gr = guide.getBoundingClientRect();
      if (gr.width > 0 && gr.height > 0) {
        rects.push({
          x: Math.round(gr.left),
          y: Math.round(gr.top),
          w: Math.round(gr.width),
          h: Math.round(gr.height)
        });
      }
    }
    return rects;
  }

  /** 用 offsetWidth/offsetHeight + 固定锚点计算布局矩形（不受 wrapper 显隐 transform 影响）。 */
  function computeRects() {
    var guideRects = computeGuideRects();
    if (!wrapper || !btn) {
      // 控制台 DOM 缺失时仍上报引导卡片命中区（仅 DOM 结构异常时出现）
      if (!guideRects.length) return null;
      return { collapsed: true, hitRects: guideRects, hotRect: { x: 0, y: 0, w: 0, h: 0 } };
    }
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var bw = btn.offsetWidth;
    var bh = btn.offsetHeight;
    if (!bw || !bh) return null;

    var btnRect = {
      x: Math.round(vw - xgRight - bw),
      y: Math.round(vh - xgBottom - bh),
      w: Math.round(bw),
      h: Math.round(bh)
    };

    var collapsed = !!(panel && panel.classList.contains('panel-hidden'));
    var panelRect = null;
    if (panel && !collapsed) {
      var pw = panel.offsetWidth;
      var ph = panel.offsetHeight;
      if (pw > 0 && ph > 0) {
        var gap = 12;
        try {
          var g = parseFloat(getComputedStyle(wrapper).rowGap);
          if (isFinite(g)) gap = g;
        } catch (err) {
          // 忽略
        }
        panelRect = {
          x: Math.round(vw - xgRight - pw),
          y: Math.round(btnRect.y - gap - ph),
          w: Math.round(pw),
          h: Math.round(ph)
        };
      }
    }

    // 命中矩形：控制台部分仅在可见时有效（隐藏后不转发面板/按钮点击）；
    // 首次引导卡片按自身可见 class 独立纳入，不依赖控制台可见状态
    var hitRects = [];
    if (visible) {
      if (panelRect) hitRects.push(panelRect);
      hitRects.push(btnRect);
    }
    for (var gi = 0; gi < guideRects.length; gi++) hitRects.push(guideRects[gi]);

    // 热区：面板（未折叠时）与圆形按钮的并集外扩 HOT_PADDING，裁到工作区内
    var sx = btnRect.x;
    var sy = btnRect.y;
    var sw = btnRect.w;
    var sh = btnRect.h;
    if (panelRect) {
      var x1 = Math.min(panelRect.x, btnRect.x);
      var y1 = Math.min(panelRect.y, btnRect.y);
      var x2 = Math.max(panelRect.x + panelRect.w, btnRect.x + btnRect.w);
      var y2 = Math.max(panelRect.y + panelRect.h, btnRect.y + btnRect.h);
      sx = x1;
      sy = y1;
      sw = x2 - x1;
      sh = y2 - y1;
    }
    var wb = workBoundsInPage(vw, vh);
    var maxX = wb.right;
    var maxY = wb.bottom;
    var hx1 = clamp(sx - HOT_PADDING, 0, maxX);
    var hy1 = clamp(sy - HOT_PADDING, 0, maxY);
    var hx2 = clamp(sx + sw + HOT_PADDING, 0, maxX);
    var hy2 = clamp(sy + sh + HOT_PADDING, 0, maxY);
    var hotRect = {
      x: Math.round(hx1),
      y: Math.round(hy1),
      w: Math.round(hx2 - hx1),
      h: Math.round(hy2 - hy1)
    };

    return { collapsed: collapsed, hitRects: hitRects, hotRect: hotRect };
  }

  function report() {
    try {
      post({
        type: 'state',
        visible: visible,
        collapsed: lastSent.collapsed,
        hitRects: lastSent.hitRects,
        hotRect: lastSent.hotRect,
        viewport: { w: window.innerWidth, h: window.innerHeight }
      });
    } catch (err) {
      // 忽略
    }
  }

  function measureNow() {
    var r = computeRects();
    if (!r) return;
    lastSent = { visible: visible, collapsed: r.collapsed, hitRects: r.hitRects, hotRect: r.hotRect };
    var key = JSON.stringify({ s: lastSent, vw: window.innerWidth, vh: window.innerHeight });
    if (key === lastKey) return;
    lastKey = key;
    report();
  }

  function scheduleMeasure() {
    if (measureTimer) return;
    measureTimer = setTimeout(function () {
      measureTimer = null;
      measureNow();
    }, MEASURE_THROTTLE_MS);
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
    log('show ' + JSON.stringify({ reason: reason, hoverInside: hoverInside, held: held }));
    measureNow();
  }

  function hide(reason) {
    clearHideTimer();
    if (!visible) return;
    visible = false;
    if (wrapper) wrapper.classList.add('xg-console-hidden');
    log('hide ' + JSON.stringify({ reason: reason, hoverInside: hoverInside, held: held }));
    measureNow();
  }

  function scheduleHide(delay, reason) {
    if (held || hoverInside) return;
    clearHideTimer();
    hideTimer = setTimeout(function () {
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
    autoHideTimer = setTimeout(function () {
      autoHideTimer = null;
      autoHideDone = true;
      if (!held && !hoverInside) {
        hide('auto');
      } else {
        log('auto-hide skipped ' + JSON.stringify({ hoverInside: hoverInside, held: held }));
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

  // 引导卡片懒创建且以 class 切换显隐：出现/显隐变化/移除时触发重新测量并上报宿主
  var guideObserved = false;
  function watchGuide() {
    var guide = document.getElementById('mj-onboard');
    if (!guide) {
      if (guideObserved) {
        guideObserved = false;
        scheduleMeasure();
      }
      return;
    }
    if (guide.__xgObserved) return;
    guide.__xgObserved = true;
    guideObserved = true;
    try {
      new MutationObserver(function () { scheduleMeasure(); })
        .observe(guide, { attributes: true, attributeFilter: ['class'] });
    } catch (err) {
      // 忽略
    }
    // 显隐 CSS 过渡（transform/scale）结束后补测一次，避免命中区取到过渡中间态
    try {
      guide.addEventListener('transitionend', function () { scheduleMeasure(); }, false);
    } catch (err) {
      // 忽略
    }
    scheduleMeasure();
  }

  function installGuideWatchers() {
    try {
      new MutationObserver(function () { watchGuide(); }).observe(document.body, { childList: true });
    } catch (err) {
      // 忽略
    }
    watchGuide();
  }

  function setup() {
    injectStyle();
    // 点击委托不依赖面板节点，必须在早退前绑定（按钮可能稍后才渲染）
    bindCursorClick();
    syncCursorButton();

    panel = document.getElementById('control-panel');
    btn = document.getElementById('btn-toggle-ui');
    wrapper = panel ? panel.parentElement : null;
    if (!wrapper || !btn) {
      log('control panel not found (dom ready)');
      installGuideWatchers();
      return;
    }

    wrapper.classList.add('xg-console');
    log(
      'ready ' +
        JSON.stringify({
          xgRight: xgRight,
          xgBottom: xgBottom,
          bounds: bounds,
          workArea: workArea,
          viewport: [window.innerWidth, window.innerHeight]
        })
    );

    // 面板折叠（#btn-toggle-ui 切 .panel-hidden）或窗口尺寸变化时重新测量
    try {
      var mo = new MutationObserver(function () { scheduleMeasure(); });
      mo.observe(panel, { attributes: true, attributeFilter: ['class'] });
    } catch (err) {
      // 忽略
    }
    try {
      var ro = new ResizeObserver(function () { scheduleMeasure(); });
      ro.observe(panel);
      ro.observe(btn);
      ro.observe(wrapper);
    } catch (err) {
      // 忽略
    }
    window.addEventListener('resize', scheduleMeasure);

    // 按住/拖动控制台期间保持显示（真实 DOM pointer 事件来自宿主转发的 CDP Input.dispatchMouseEvent）
    document.addEventListener(
      'pointerdown',
      function (e) {
        if (!visible || !wrapper) return;
        var t = e.target;
        if (!(t instanceof Node) || !wrapper.contains(t)) return;
        held = true;
        clearHideTimer();
        cancelAutoHide('press');
        show('press');
        clearHoldTimer();
        holdTimer = setTimeout(function () {
          holdTimer = null;
          held = false;
          if (!hoverInside) scheduleHide(LEAVE_HIDE_DELAY_MS, 'hold-timeout');
        }, HOLD_SAFETY_MS);
      },
      true
    );
    window.addEventListener('pointerup', function () { releaseHold('release'); }, true);
    window.addEventListener('pointercancel', function () { releaseHold('cancel'); }, true);
    window.addEventListener('blur', function () { releaseHold('blur'); }, true);

    installGuideWatchers();
    measureNow();

    if (document.readyState === 'complete') {
      armAutoHide(AUTO_HIDE_FALLBACK_MS, 'load-fallback');
    }
  }

  // ---- 宿主消息处理 ----

  function onHover(inside) {
    inside = !!inside;
    if (inside) {
      clearHideTimer();
      hoverInside = true;
      cancelAutoHide('hover');
      show('hover');
    } else {
      hoverInside = false;
      if (!held) scheduleHide(LEAVE_HIDE_DELAY_MS, 'leave');
    }
  }

  function applyEnv(msg) {
    if (msg.bounds && typeof msg.bounds === 'object') bounds = msg.bounds;
    if (msg.workArea && typeof msg.workArea === 'object') workArea = msg.workArea;
    recomputeInsets();
    injectStyle();
    applyInsetsToStyle();
    scheduleMeasure();
  }

  function handleHostMessage(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'hover') {
      onHover(!!m.inside);
    } else if (m.type === 'shown') {
      // 宿主在壁纸窗口成功挂载到桌面层（或 reload 完成且已挂载）后通知：从此刻起完整可见约 4 秒再淡化
      armAutoHide(AUTO_HIDE_DELAY_MS, 'attached');
    } else if (m.type === 'env') {
      // 显示设置变化：宿主发来新的 bounds / workArea
      applyEnv(m);
    } else if (m.type === 'cursor') {
      if (window.__MJ_FX__ && typeof window.__MJ_FX__.onCursor === 'function') {
        window.__MJ_FX__.onCursor(m.x, m.y, !!m.inside, !!m.interactive);
      }
    } else if (m.type === 'clickEffect') {
      if (window.__MJ_FX__ && typeof window.__MJ_FX__.onClick === 'function') {
        window.__MJ_FX__.onClick(m.x, m.y);
      }
    } else if (m.type === 'exitShatter') {
      if (window.__MJ_FX__ && typeof window.__MJ_FX__.triggerExitShatter === 'function') {
        window.__MJ_FX__.triggerExitShatter({ isHostExit: true });
      } else {
        post({ type: 'exitShatterDone' });
      }
    } else if (m.type === 'cursorSetting') {
      // 宿主下发/校正自定义光标开关：更新按钮、__MJ_HOST__ 并通知页面
      setHostCursorEnabled(!!m.enabled, true);
    } else if (m.type === 'fullscreenApp') {
      // 宿主检测到全屏应用状态变化：切换 html.mj-fullscreen-app 并通知页面
      applyFullscreenApp(!!m.active);
    } else if (m.type === 'updateStatus') {
      // 宿主下发更新状态快照：存入 __MJ_HOST__.update 并派发 mj-update-status
      hostUpdate = m;
      publishHostState();
      emit('mj-update-status', m);
    }
  }

  // 页面错误转发给宿主日志
  window.addEventListener('error', function (e) {
    try {
      var msg = e && e.message ? e.message : 'unknown error';
      var where = e && e.filename ? ' @ ' + e.filename + ':' + (e.lineno || 0) : '';
      post({ type: 'log', level: 'error', message: '[xg-console] window error: ' + msg + where });
    } catch (err) {
      // 忽略
    }
  });
  window.addEventListener('unhandledrejection', function (e) {
    try {
      var r = e ? e.reason : null;
      var msg = r && r.message ? r.message : String(r);
      post({ type: 'log', level: 'error', message: '[xg-console] unhandled rejection: ' + msg });
    } catch (err) {
      // 忽略
    }
  });

  window.addEventListener('load', function () {
    measureNow();
    armAutoHide(AUTO_HIDE_FALLBACK_MS, 'load-fallback');
  });

  // 尽早绑定 chrome.webview；若暂不可用则轮询重试 + DOMContentLoaded 兜底
  if (!ensureHostBound()) {
    document.addEventListener('DOMContentLoaded', function () { ensureHostBound(); }, { once: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
})();
