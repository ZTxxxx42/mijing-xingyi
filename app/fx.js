// 秘境星仪 — 运行时视觉特效与首次使用引导模块
//
// 包含三项核心能力：
//   1. 运行时鼠标与点击特效：主题色自适应星尘光轨、旋转星盘微准星、点击波纹/符文环/星火/晶屑；
//      金属层级对齐原生宿主 .cur（香槟金高光 → 鎏金 → 暗铜 → 黑曜石内芯），四主题自动跟随；
//   2. 退出程序碎屏动画：从屏幕中心放射状蔓延玻璃裂纹 → 短暂蓄力定格 → 实时画面碎裂坠落与 3D 翻滚；
//   3. 首次使用引导卡片：三步核心操作引导（拖拽/滚轮/控制台与托盘），支持随时从控制台标题栏「?」重播。
//
// 另提供：
//   - window.__MJ_FX__.pointer 归一化指针（[-1,1]，原点为视口中心）与 mj-pointer 自定义事件，供 3D 场景视差读取；
//   - 全屏应用低占用联动：html.mj-fullscreen-app 且无 html.mj-power-off 时暂停运行时特效（碎屏退出不受影响）；
//
// 兼容双环境：
//   - 独立浏览器：直接监听 pointermove / pointerdown，Ctrl+Shift+E 可预览碎屏动画；
//   - Windows WebView2 原生宿主：接收 preload.js 转发的 cursor / clickEffect / exitShatter 消息。
'use strict';

(function () {
  var THEME_PALETTES = {
    obsidianGold: {
      accent: '#ffba42',
      accentStrong: '#e5a032',
      secondary: '#ffe299',
      rgb: [255, 186, 66],
      secRgb: [255, 226, 153],
      crack: '#fff2cc',
      glow: 'rgba(255, 186, 66, 0.38)',
      glowSoft: 'rgba(255, 186, 66, 0.10)',
      iconGlow: 'rgba(255, 200, 96, 0.20)',
      border: 'rgba(255, 198, 92, 0.30)',
      // 金属层级派生色（对齐原生 .cur 黑曜鎏金：香槟金高光 → 鎏金 → 暗铜 → 黑曜石内芯）
      champagne: '#f1dcae',
      champagneRgb: [241, 220, 174],
      bronze: '#7a5a2c',
      bronzeRgb: [122, 90, 44],
      obsidian: '#181426',
      obsidianRgb: [24, 20, 38],
      spark: '#f6e8c6',
      sparkRgb: [246, 232, 198]
    },
    celestialSilver: {
      accent: '#38e8ff',
      accentStrong: '#1fb8d6',
      secondary: '#bae6fd',
      rgb: [56, 232, 255],
      secRgb: [186, 230, 253],
      crack: '#e0f7ff',
      glow: 'rgba(56, 232, 255, 0.34)',
      glowSoft: 'rgba(56, 232, 255, 0.09)',
      iconGlow: 'rgba(125, 236, 255, 0.20)',
      border: 'rgba(103, 232, 249, 0.32)',
      // 冰银冷钢层级：霜白高光 → 冰蓝鎏光 → 深钢蓝暗铜 → 冷蓝黑曜石
      champagne: '#e6fbff',
      champagneRgb: [230, 251, 255],
      bronze: '#2b5a6e',
      bronzeRgb: [43, 90, 110],
      obsidian: '#0c1622',
      obsidianRgb: [12, 22, 34],
      spark: '#d9f6ff',
      sparkRgb: [217, 246, 255]
    },
    arcaneEmerald: {
      accent: '#22f2a6',
      accentStrong: '#1c9e78',
      secondary: '#a7f3d0',
      rgb: [34, 242, 166],
      secRgb: [167, 243, 208],
      crack: '#d1fae5',
      glow: 'rgba(34, 242, 166, 0.34)',
      glowSoft: 'rgba(34, 242, 166, 0.09)',
      iconGlow: 'rgba(110, 245, 194, 0.20)',
      border: 'rgba(52, 211, 153, 0.30)',
      // 翠玉秘银层级：浅翠高光 → 翠绿鎏光 → 深黛绿暗铜 → 墨绿黑曜石
      champagne: '#d9ffe9',
      champagneRgb: [217, 255, 233],
      bronze: '#1f6b55',
      bronzeRgb: [31, 107, 85],
      obsidian: '#0a1a14',
      obsidianRgb: [10, 26, 20],
      spark: '#e6fff2',
      sparkRgb: [230, 255, 242]
    },
    voidAmethyst: {
      accent: '#d946ef',
      accentStrong: '#b23ad0',
      secondary: '#f0abfc',
      rgb: [217, 70, 239],
      secRgb: [240, 171, 252],
      crack: '#fae8ff',
      glow: 'rgba(217, 70, 239, 0.36)',
      glowSoft: 'rgba(217, 70, 239, 0.10)',
      iconGlow: 'rgba(232, 130, 250, 0.20)',
      border: 'rgba(232, 121, 249, 0.32)',
      // 虚空紫晶层级：浅紫高光 → 紫晶鎏光 → 深紫暗铜 → 暗紫黑曜石
      champagne: '#fbe3ff',
      champagneRgb: [251, 227, 255],
      bronze: '#5e2a78',
      bronzeRgb: [94, 42, 120],
      obsidian: '#150b20',
      obsidianRgb: [21, 11, 32],
      spark: '#f7d4ff',
      sparkRgb: [247, 212, 255]
    }
  };

  var currentThemeKey = 'obsidianGold';
  var palette = THEME_PALETTES.obsidianGold;

  function applyThemePalette(key) {
    if (!key || !THEME_PALETTES[key]) return;
    currentThemeKey = key;
    palette = THEME_PALETTES[key];
    var root = document.documentElement;
    if (root && root.style) {
      root.style.setProperty('--mj-accent', palette.accent);
      root.style.setProperty('--mj-accent-strong', palette.accentStrong);
      root.style.setProperty('--mj-secondary', palette.secondary);
      root.style.setProperty('--mj-glow', palette.glow);
      root.style.setProperty('--mj-glow-soft', palette.glowSoft);
      root.style.setProperty('--mj-icon-glow', palette.iconGlow);
      root.style.setProperty('--mj-border', palette.border);
      root.style.setProperty('--mj-cursor', buildCursorCss(palette, false));
      root.style.setProperty('--mj-cursor-pointer', buildCursorCss(palette, true));
      root.style.setProperty('--mj-cursor-grab', buildGrabCursorCss(palette, false));
      root.style.setProperty('--mj-cursor-grabbing', buildGrabCursorCss(palette, true));
    }
    // 宿主模式：同步重建交互区叠加用星盘位图（独立浏览器模式由 CSS 自定义指针承担）
    if (window.__XG_ENV__) {
      loadHostCursorImage(buildCursorSVG(palette, true));
    }
    // 循环休眠时清掉旧主题残留像素；仍在播放时唤醒重绘
    if (hasActiveFx()) {
      wakeLoop();
    } else if (ctx && vw > 0 && vh > 0) {
      ctx.clearRect(0, 0, vw, vh);
    }
  }

  // ---- 颜色工具（用于从主题调色板派生金属层级色，避免硬编码）----
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(rgb) {
    function c(v) {
      var s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return s.length < 2 ? '0' + s : s;
    }
    return '#' + c(rgb[0]) + c(rgb[1]) + c(rgb[2]);
  }

  function mixHex(a, b, t) {
    var ra = hexToRgb(a);
    var rb = hexToRgb(b);
    return rgbToHex([
      ra[0] + (rb[0] - ra[0]) * t,
      ra[1] + (rb[1] - ra[1]) * t,
      ra[2] + (rb[2] - ra[2]) * t
    ]);
  }

  // ---- 主题星盘光标 SVG（32x32，热点居中 16,16）----
  // 统一供 CSS 自定义光标（独立浏览器模式）与宿主交互区叠加位图复用
  // 造型语言对齐原生宿主 .cur（黑曜鎏金）：由外到内 = 黑曜投影 → 暗铜外环 → 鎏金细环
  // → 香槟金刻度/高光 → 黑曜石内芯；颜色全部取自 pal（四主题自动跟随，不硬编码金色）
  function buildCursorSVG(pal, isPointer) {
    var accent = pal.accent;
    var secondary = pal.secondary;
    var champagne = pal.champagne || mixHex(pal.secondary, '#ffffff', 0.25);
    var bronze = pal.bronze || mixHex(pal.accentStrong || pal.accent, '#000000', 0.5);
    var obsidian = pal.obsidian || '#181426';
    var obsDeep = mixHex(obsidian, '#000000', 0.62); // 黑曜石最深处
    var obsHi = mixHex(obsidian, '#ffffff', 0.07);   // 左上受光微亮
    var id = isPointer ? 'p' : 'n';
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>";
    svg += '<defs>';
    svg += "<radialGradient id='mjObs" + id + "' cx='46%' cy='34%' r='74%'>" +
      "<stop offset='0' stop-color='" + obsHi + "'/>" +
      "<stop offset='0.5' stop-color='" + obsidian + "'/>" +
      "<stop offset='1' stop-color='" + obsDeep + "'/></radialGradient>";
    svg += "<linearGradient id='mjGold" + id + "' x1='0.12' y1='0.06' x2='0.88' y2='0.96'>" +
      "<stop offset='0' stop-color='" + champagne + "'/>" +
      "<stop offset='0.46' stop-color='" + accent + "'/>" +
      "<stop offset='1' stop-color='" + bronze + "'/></linearGradient>";
    svg += '</defs>';
    if (isPointer) {
      // 可点击态（星盘加环）：外圈虚线星环 + 加宽鎏金环 + 四向星珠 + 更大八芒星，与普通态明显区分
      svg += "<circle cx='16' cy='16' r='14.7' fill='none' stroke='" + champagne + "' stroke-width='0.7' stroke-opacity='0.42' stroke-dasharray='2.4 3.1'/>";
      svg += "<circle cx='16' cy='16' r='13.3' fill='" + obsDeep + "' fill-opacity='0.62'/>";
      svg += "<circle cx='16' cy='16' r='12.8' fill='url(#mjObs" + id + ")'/>";
      svg += "<circle cx='16' cy='16' r='12.35' fill='none' stroke='" + bronze + "' stroke-width='1.45'/>";
      svg += "<circle cx='16' cy='16' r='11.35' fill='none' stroke='url(#mjGold" + id + ")' stroke-width='1.15'/>";
      svg += "<circle cx='16' cy='16' r='9.1' fill='none' stroke='" + secondary + "' stroke-width='0.7' stroke-opacity='0.72' stroke-dasharray='1.9 2.3'/>";
      // 四向星珠（落于暗铜外环上）
      svg += "<circle cx='16' cy='3.65' r='0.85' fill='" + secondary + "'/>" +
        "<circle cx='28.35' cy='16' r='0.85' fill='" + secondary + "'/>" +
        "<circle cx='16' cy='28.35' r='0.85' fill='" + secondary + "'/>" +
        "<circle cx='3.65' cy='16' r='0.85' fill='" + secondary + "'/>";
      // 四短斜芒（香槟金，位于主芒之下）
      svg += "<path d='M22.25 9.75 L18.6 16 L22.25 22.25 L16 18.6 L9.75 22.25 L13.4 16 L9.75 9.75 L16 13.4 Z' fill='" + secondary + "' fill-opacity='0.86'/>";
      // 四长主芒（香槟金 → 鎏金 → 暗铜渐变）
      svg += "<path d='M16 6.75 L17.7 14.3 L25.25 16 L17.7 17.7 L16 25.25 L14.3 17.7 L6.75 16 L14.3 14.3 Z' fill='url(#mjGold" + id + ")'/>";
      // 左上高光弧（细而克制）
      svg += "<path d='M5.04 13.06 A11.35 11.35 0 0 1 13.06 5.04' fill='none' stroke='" + champagne + "' stroke-width='0.65' stroke-opacity='0.6' stroke-linecap='round'/>";
      // 中心：黑曜石核 + 暗铜圈 + 香槟金芯
      svg += "<circle cx='16' cy='16' r='2.75' fill='" + obsDeep + "' stroke='" + bronze + "' stroke-width='0.6'/>";
      svg += "<circle cx='16' cy='16' r='1.65' fill='" + secondary + "'/>";
      svg += "<circle cx='16' cy='16' r='0.75' fill='" + champagne + "'/>";
    } else {
      // 普通态（星盘准星）：黑曜星盘 + 暗铜/鎏金双细环 + 香槟刻度 + 双色八芒
      svg += "<circle cx='16' cy='16' r='13.2' fill='" + obsDeep + "' fill-opacity='0.5'/>";
      svg += "<circle cx='16' cy='16' r='12.3' fill='url(#mjObs" + id + ")'/>";
      svg += "<circle cx='16' cy='16' r='11.75' fill='none' stroke='" + bronze + "' stroke-width='1.3'/>";
      svg += "<circle cx='16' cy='16' r='10.8' fill='none' stroke='url(#mjGold" + id + ")' stroke-width='0.95'/>";
      svg += "<circle cx='16' cy='16' r='8.4' fill='none' stroke='" + secondary + "' stroke-width='0.6' stroke-opacity='0.6' stroke-dasharray='1.35 2.15'/>";
      // 四向刻度（南北东西）
      svg += "<path d='M16 3.9 V5.4 M16 26.6 V28.1 M3.9 16 H5.4 M26.6 16 H28.1' fill='none' stroke='" + secondary + "' stroke-width='0.75' stroke-opacity='0.66' stroke-linecap='round'/>";
      // 四短斜芒（香槟金，位于主芒之下）
      svg += "<path d='M21.16 10.84 L18.3 16 L21.16 21.16 L16 18.3 L10.84 21.16 L13.7 16 L10.84 10.84 L16 13.7 Z' fill='" + secondary + "' fill-opacity='0.72'/>";
      // 四长主芒（香槟金 → 鎏金 → 暗铜渐变）
      svg += "<path d='M16 6.95 L17.42 14.58 L25.05 16 L17.42 17.42 L16 25.05 L14.58 17.42 L6.95 16 L14.58 14.58 Z' fill='url(#mjGold" + id + ")'/>";
      // 左上高光弧（细而克制）
      svg += "<path d='M5.62 13.22 A10.75 10.75 0 0 1 13.22 5.62' fill='none' stroke='" + champagne + "' stroke-width='0.6' stroke-opacity='0.55' stroke-linecap='round'/>";
      // 中心：黑曜石核 + 暗铜圈 + 香槟金芯
      svg += "<circle cx='16' cy='16' r='2.35' fill='" + obsDeep + "' stroke='" + bronze + "' stroke-width='0.55'/>";
      svg += "<circle cx='16' cy='16' r='1.35' fill='" + secondary + "'/>";
      svg += "<circle cx='16' cy='16' r='0.55' fill='" + champagne + "'/>";
    }
    svg += '</svg>';
    return svg;
  }

  function svgToDataUri(svg) {
    return 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27');
  }

  function buildCursorCss(pal, isPointer) {
    var svg = buildCursorSVG(pal, isPointer);
    return 'url("' + svgToDataUri(svg) + '") 16 16, ' + (isPointer ? 'pointer' : 'auto');
  }

  // ---- 拖拽旋转态星盘/齿轮握持光标 SVG（替代浏览器原生白色小手 grab/grabbing）----
  function buildGrabCursorSVG(pal, isGrabbing) {
    var accent = pal.accent;
    var secondary = pal.secondary;
    var champagne = pal.champagne || mixHex(pal.secondary, '#ffffff', 0.25);
    var bronze = pal.bronze || mixHex(pal.accentStrong || pal.accent, '#000000', 0.5);
    var obsidian = pal.obsidian || '#181426';
    var obsDeep = mixHex(obsidian, '#000000', 0.65);
    var obsHi = mixHex(obsidian, '#ffffff', 0.08);
    var id = isGrabbing ? 'gg' : 'gr';
    var rOuter = isGrabbing ? 11.2 : 12.6;
    var rInner = isGrabbing ? 8.0 : 9.4;
    var clawShift = isGrabbing ? 1.5 : 0;
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>";
    svg += '<defs>';
    svg += "<radialGradient id='mjObs" + id + "' cx='46%' cy='34%' r='74%'>" +
      "<stop offset='0' stop-color='" + obsHi + "'/>" +
      "<stop offset='0.52' stop-color='" + obsidian + "'/>" +
      "<stop offset='1' stop-color='" + obsDeep + "'/></radialGradient>";
    svg += "<linearGradient id='mjGold" + id + "' x1='0.12' y1='0.06' x2='0.88' y2='0.96'>" +
      "<stop offset='0' stop-color='" + champagne + "'/>" +
      "<stop offset='0.46' stop-color='" + accent + "'/>" +
      "<stop offset='1' stop-color='" + bronze + "'/></linearGradient>";
    svg += '</defs>';
    if (isGrabbing) {
      svg += "<circle cx='16' cy='16' r='14.4' fill='none' stroke='" + accent + "' stroke-width='0.75' stroke-opacity='0.55' stroke-dasharray='2.2 2.4'/>";
    }
    svg += "<circle cx='16' cy='16' r='" + (rOuter + 0.8) + "' fill='" + obsDeep + "' fill-opacity='0.58'/>";
    svg += "<circle cx='16' cy='16' r='" + rOuter + "' fill='url(#mjObs" + id + ")' stroke='" + bronze + "' stroke-width='1.25'/>";
    svg += "<circle cx='16' cy='16' r='" + (rOuter - 1.1) + "' fill='none' stroke='url(#mjGold" + id + ")' stroke-width='1.05'/>";
    svg += "<circle cx='16' cy='16' r='" + rInner + "' fill='none' stroke='" + secondary + "' stroke-width='0.65' stroke-opacity='0.72' stroke-dasharray='1.6 2.1'/>";
    var a1 = 4.6 + clawShift;
    var a2 = 27.4 - clawShift;
    svg += "<path d='M16 " + a1 + " L18.2 " + (a1 + 3.0) + " L13.8 " + (a1 + 3.0) + " Z " +
      "M16 " + a2 + " L18.2 " + (a2 - 3.0) + " L13.8 " + (a2 - 3.0) + " Z " +
      "M" + a1 + " 16 L" + (a1 + 3.0) + " 13.8 L" + (a1 + 3.0) + " 18.2 Z " +
      "M" + a2 + " 16 L" + (a2 - 3.0) + " 13.8 L" + (a2 - 3.0) + " 18.2 Z' fill='url(#mjGold" + id + ")'/>";
    svg += "<circle cx='16' cy='16' r='" + (isGrabbing ? 3.2 : 2.5) + "' fill='" + obsDeep + "' stroke='" + accent + "' stroke-width='0.9'/>";
    svg += "<circle cx='16' cy='16' r='" + (isGrabbing ? 1.85 : 1.3) + "' fill='" + (isGrabbing ? champagne : secondary) + "'/>";
    svg += '</svg>';
    return svg;
  }

  function buildGrabCursorCss(pal, isGrabbing) {
    var svg = buildGrabCursorSVG(pal, isGrabbing);
    return 'url("' + svgToDataUri(svg) + '") 16 16, ' + (isGrabbing ? 'grabbing' : 'grab');
  }

  // ---- 宿主模式交互区星盘光标位图 ----
  // 壁纸层不拥有系统光标所有权，宿主模式绝不隐藏系统箭头，仅在交互命中区内叠加星盘图形
  var hostCursorImg = null;
  var hostCursorReady = false;
  var hostCursorToken = 0;
  var HOST_CURSOR_DRAW_SIZE = 28; // 略收敛叠加星盘尺寸，与系统箭头并存不显笨重

  function loadHostCursorImage(svgSource) {
    hostCursorToken++;
    var token = hostCursorToken;
    hostCursorReady = false;
    hostCursorImg = null;
    if (typeof Image !== 'function') return;
    var img = new Image();
    img.onload = function () {
      if (token !== hostCursorToken) return;
      hostCursorImg = img;
      hostCursorReady = true;
      if (hasActiveFx()) wakeLoop();
    };
    img.onerror = function () {
      if (token !== hostCursorToken) return;
      hostCursorImg = null;
      hostCursorReady = false;
    };
    img.src = svgToDataUri(svgSource);
  }

  function rgba(rgbArr, alpha) {
    return 'rgba(' + rgbArr[0] + ',' + rgbArr[1] + ',' + rgbArr[2] + ',' + alpha.toFixed(3) + ')';
  }

  // 向 window 派发自定义事件（兼容旧环境：异常时静默忽略，不影响主流程）
  function emitWindowEvent(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (err) {
      // 忽略
    }
  }

  // 数值平滑插值（smoothstep），用于碎屏淡出等缓动
  function smoothstep(a, b, x) {
    if (b <= a) return x >= b ? 1 : 0;
    var t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // ---- 画布管理 ----
  var fxCanvas = null;
  var ctx = null;
  var vw = 0;
  var vh = 0;
  var dpr = 1;
  // 光轨 / 光晕均为柔光效果，像素比封顶 1.5 可显著降低 4K/150% 屏填充开销
  var FX_DPR_MAX = 1.5;

  function ensureCanvas() {
    if (fxCanvas && ctx) return true;
    fxCanvas = document.getElementById('mj-fx-canvas');
    if (!fxCanvas) {
      fxCanvas = document.createElement('canvas');
      fxCanvas.id = 'mj-fx-canvas';
      fxCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(fxCanvas);
    }
    ctx = fxCanvas.getContext('2d');
    resizeCanvas();
    return !!ctx;
  }

  function resizeCanvas() {
    if (!fxCanvas) return;
    // 碎屏动画进行中不重置画布，避免几何/快照与画布尺寸错位（动画仅 1.66s）
    if (shatter && shatter.active) return;
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, FX_DPR_MAX);
    fxCanvas.width = Math.max(1, Math.round(vw * dpr));
    fxCanvas.height = Math.max(1, Math.round(vh * dpr));
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- 运行时鼠标光轨与微准星状态 ----
  var cursor = {
    x: -200,
    y: -200,
    rx: -200,
    ry: -200,
    alpha: 0,
    targetAlpha: 0,
    inside: false,
    interactive: false,
    pressed: false,
    ringRadius: 12,
    angle: 0,
    lastMoveAt: 0,
    lastEmitX: 0,
    lastEmitY: 0
  };

  var trail = []; // [{x, y, age, maxAge}]
  var motes = []; // [{x, y, vx, vy, r, age, maxAge, tone}] tone: 0 香槟金 / 1 鎏金主色 / 2 高光次色
  var clicks = []; // [{x, y, age, maxAge, sparks[], shards[], rot}]

  var MAX_TRAIL = 22;
  var MAX_MOTES = 48;
  var MAX_CLICKS = 8;

  var rafId = null;
  var lastTs = 0;
  var lastDrawTs = 0;
  // 运行时特效（非碎屏）绘制节流：约 30fps，碎屏动画不节流
  var RUNTIME_FRAME_MS = 31;
  var lastClickStamp = 0;
  var lastClickX = -999;
  var lastClickY = -999;

  // ---- 碎屏退出动画状态 ----
  var shatter = null; // { active, time, snap, geo, onDone, doneCalled, isHostExit }
  var hostExitNotified = false; // 本轮宿主退出是否已回发 exitShatterDone（只发一次）
  var exitWatchdogTimer = null; // 宿主退出兜底定时器（rAF 异常/挂起时仍能收尾）
  // 全屏低占用暂停状态：pauseActive 表示当前处于暂停；pauseCleared 记录残留是否已清过一次
  var pauseActive = false;
  var pauseCleared = false;

  function wakeLoop() {
    if (rafId !== null) return;
    lastTs = performance.now();
    lastDrawTs = 0; // 休眠唤醒后的首帧立即绘制，不受 30fps 节流影响
    rafId = requestAnimationFrame(tick);
  }

  function hasActiveFx() {
    if (shatter && shatter.active) return true;
    if (cursor.alpha > 0.015 || cursor.targetAlpha > 0) return true;
    if (trail.length > 0 || motes.length > 0 || clicks.length > 0) return true;
    return false;
  }

  // ---- 归一化指针（供 3D 场景视差 / 宿主叠加层使用）----
  // x / y 以视口中心为原点，范围 [-1, 1]；inside 表示指针是否位于桌面层内
  var pointerState = { x: 0, y: 0, inside: false };
  var pointerLastX = 0;
  var pointerLastY = 0;
  var pointerLastInside = false;
  var POINTER_EMIT_EPS = 0.012; // 归一化坐标变化超过阈值才派发 mj-pointer，避免高频刷屏

  function updatePointer(x, y, inside) {
    var nowInside = !!inside;
    var nx = 0;
    var ny = 0;
    if (nowInside && typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y)) {
      var w = window.innerWidth || 1;
      var h = window.innerHeight || 1;
      nx = Math.max(-1, Math.min(1, (x / w) * 2 - 1));
      ny = Math.max(-1, Math.min(1, (y / h) * 2 - 1));
    }
    pointerState.x = nx;
    pointerState.y = ny;
    pointerState.inside = nowInside;
    if (nowInside !== pointerLastInside ||
        Math.abs(nx - pointerLastX) >= POINTER_EMIT_EPS ||
        Math.abs(ny - pointerLastY) >= POINTER_EMIT_EPS) {
      pointerLastX = nx;
      pointerLastY = ny;
      pointerLastInside = nowInside;
      emitWindowEvent('mj-pointer', { x: nx, y: ny, inside: nowInside });
    }
  }

  function onCursorInput(x, y, inside, interactive) {
    // 指针归一化状态在宿主/独立模式都要更新（碎屏退出期间也保持最新，供 3D 场景视差读取）
    if (typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y)) {
      updatePointer(x, y, !!inside);
    } else if (inside === false) {
      updatePointer(0, 0, false);
    }
    if (shatter && shatter.active) return;
    if (isExiting()) return;
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return;

    var wasInside = cursor.inside;
    var nowInside = !!inside;
    // interactive 仅在第 4 参数传入且光标位于桌面层时有效；旧 3 参数调用按 false 处理
    var nextInteractive = nowInside && !!interactive;
    cursor.inside = nowInside;
    cursor.interactive = nextInteractive;
    cursor.targetAlpha = nowInside ? 1 : 0;
    cursor.lastMoveAt = performance.now();

    if (!nowInside) {
      cursor.pressed = false;
      cursor.interactive = false;
      wakeLoop();
      return;
    }

    if (!wasInside) {
      // 重新进入桌面层：重置位置并清空旧轨迹，避免与远处残留点连成横跨屏幕的长线
      cursor.x = x;
      cursor.y = y;
      cursor.rx = x;
      cursor.ry = y;
      cursor.lastEmitX = x;
      cursor.lastEmitY = y;
      trail.length = 0;
    } else if (cursor.rx < -100 || cursor.alpha < 0.04) {
      cursor.rx = x;
      cursor.ry = y;
      cursor.lastEmitX = x;
      cursor.lastEmitY = y;
    }

    // 独立模式 idle 唤醒：先把画布星环 alpha 抬到可见阈值，与 CSS 星盘短暂交叠；
    // idle 类延后到下一帧绘制后由 restoreDynamicCursorIfReady() 移除，避免出现指针空窗
    var rootEl = document.documentElement;
    if (!isWallpaperManagedCursor() && rootEl && rootEl.classList && rootEl.classList.contains('mj-cursor-idle')) {
      if (cursor.alpha < 0.85) cursor.alpha = 0.85;
      cursor.targetAlpha = 1;
    }

    var dx = x - cursor.x;
    var dy = y - cursor.y;
    var dist = Math.hypot(dx, dy);

    cursor.x = x;
    cursor.y = y;

    if (dist > 1.2 || trail.length === 0) {
      trail.push({ x: x, y: y, age: 0, maxAge: 0.34 });
      if (trail.length > MAX_TRAIL) trail.shift();
    }

    // 移动速度较快时沿轨迹散落微小星尘
    var sinceEmit = Math.hypot(x - cursor.lastEmitX, y - cursor.lastEmitY);
    if (sinceEmit > 20 && motes.length < MAX_MOTES) {
      cursor.lastEmitX = x;
      cursor.lastEmitY = y;
      var ang = Math.random() * Math.PI * 2;
      var spd = 8 + Math.random() * 22;
      motes.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(ang) * spd - dx * 0.14,
        vy: Math.sin(ang) * spd - dy * 0.14 - 8,
        r: 0.9 + Math.random() * 1.4,
        age: 0,
        maxAge: 0.45 + Math.random() * 0.35,
        tone: Math.floor(Math.random() * 3)
      });
    }

    // 立即唤醒绘制循环：即使指针静止（宿主 interactive 变化但坐标不变时也会调用），
    // 交互区星盘叠加的淡入/淡出与交互态切换也能及时呈现
    wakeLoop();
  }

  function isExiting() {
    return !!(document.body && document.body.classList && document.body.classList.contains('mj-exiting'));
  }

  // ---- 独立浏览器模式自定义星盘光标显隐控制 ----
  function isWallpaperManagedCursor() { return !!(window.__XG_ENV__ || window.__MJ_WE__ || typeof window.wallpaperRegisterAudioListener === "function"); }

  function enableCustomCursor() {
    // 壁纸层挂在桌面图标层之下、不接收真实鼠标事件，系统光标归桌面所有：宿主模式绝不隐藏系统指针
    if (isWallpaperManagedCursor()) return;
    // 碎屏退出期间保持系统指针，不再启用自定义光标
    if (isExiting()) return;
    var root = document.documentElement;
    if (root && root.classList) root.classList.add('mj-custom-cursor');
  }

  function disableCustomCursor() {
    var root = document.documentElement;
    if (root && root.classList) {
      root.classList.remove('mj-custom-cursor');
      root.classList.remove('mj-cursor-idle');
    }
  }

  // 空闲淡出时由 CSS 静态星盘指针接管（画布 rAF 可安全休眠，指针不会消失）
  function enableIdleCursor() {
    if (isWallpaperManagedCursor()) return;
    if (isExiting()) return;
    var root = document.documentElement;
    if (!root || !root.classList) return;
    if (!root.classList.contains('mj-custom-cursor')) return;
    root.classList.add('mj-cursor-idle');
  }

  // 画布星环重新达到可见阈值后撤下 idle 类，恢复动态星环接管指针
  function restoreDynamicCursorIfReady() {
    if (isWallpaperManagedCursor()) return;
    var root = document.documentElement;
    if (!root || !root.classList || !root.classList.contains('mj-cursor-idle')) return;
    if (!root.classList.contains('mj-custom-cursor') || (cursor.inside && cursor.targetAlpha > 0 && cursor.alpha >= 0.6)) {
      root.classList.remove('mj-cursor-idle');
    }
  }

  // 窗口失焦 / 指针离开 / 页面隐藏 / 卸载 / 碎屏退出：立即恢复系统指针并淡出画布准星
  function releaseCustomCursor() {
    disableCustomCursor();
    cursor.pressed = false;
    cursor.inside = false;
    cursor.interactive = false;
    cursor.targetAlpha = 0;
    updatePointer(0, 0, false);
    wakeLoop();
  }

  // 拖拽到窗口外松手时 pointer capture 可能抑制 leave 事件，用于补发恢复系统指针
  function isPointerOutsideOrUnfocused(e) {
    if (e && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
      if (e.clientX < 0 || e.clientY < 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
        return true;
      }
    }
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) return true;
    return false;
  }

  function spawnClickEffect(x, y) {
    if (shatter && shatter.active) return;
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return;

    // 防重复（避免原生宿主转发与页面自身 pointerdown 同时触发同一击）
    var now = performance.now();
    if (now - lastClickStamp < 48 && Math.hypot(x - lastClickX, y - lastClickY) < 12) {
      return;
    }
    lastClickStamp = now;
    lastClickX = x;
    lastClickY = y;

    // 点击同样视为活跃操作：刷新空闲计时，并（非退出态）恢复星环可见
    if (cursor.inside) {
      cursor.lastMoveAt = now;
      if (!isExiting()) cursor.targetAlpha = 1;
    }

    var sparks = [];
    var sparkCount = 16;
    for (var i = 0; i < sparkCount; i++) {
      var a = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.34;
      var spd = 95 + Math.random() * 155;
      sparks.push({
        x: x,
        y: y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        len: 8 + Math.random() * 12,
        age: 0,
        maxAge: 0.38 + Math.random() * 0.24,
        sec: i % 2 === 0
      });
    }

    var shards = [];
    var shardCount = 7;
    for (var j = 0; j < shardCount; j++) {
      var sa = (j / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      var sspd = 52 + Math.random() * 88;
      shards.push({
        x: x,
        y: y,
        vx: Math.cos(sa) * sspd,
        vy: Math.sin(sa) * sspd - 18,
        size: 3.2 + Math.random() * 3.8,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 9,
        age: 0,
        maxAge: 0.5 + Math.random() * 0.24
      });
    }

    clicks.push({
      x: x,
      y: y,
      age: 0,
      maxAge: 0.78,
      sparks: sparks,
      shards: shards,
      rot: Math.random() * Math.PI * 2
    });
    if (clicks.length > MAX_CLICKS) clicks.shift();

    cursor.ringRadius = 20;
    wakeLoop();
  }

  // ---- 更新与绘制：运行时鼠标与点击特效 ----
  function updateAndDrawRuntime(dt) {
    var now = performance.now();
    // 长时间无移动时让光环淡出至 0：alpha 收敛后 hasActiveFx() 变 false，rAF 循环自动休眠
    if (cursor.inside && now - cursor.lastMoveAt > 3600 && !cursor.pressed) {
      if (window.__XG_ENV__ && cursor.interactive) {
        // 宿主交互区：保持星盘叠加可见，不进入空闲淡出；离开交互区后恢复原有休眠逻辑
        cursor.lastMoveAt = now;
        cursor.targetAlpha = 1;
      } else {
        cursor.targetAlpha = 0;
        enableIdleCursor();
      }
    }

    var alphaEase = 1 - Math.exp(-dt * 11);
    cursor.alpha += (cursor.targetAlpha - cursor.alpha) * alphaEase;

    var posEase = 1 - Math.exp(-dt * 24);
    cursor.rx += (cursor.x - cursor.rx) * posEase;
    cursor.ry += (cursor.y - cursor.ry) * posEase;
    cursor.angle += dt * (cursor.pressed ? 2.8 : 1.05);

    var targetR = cursor.pressed ? 17 : 12;
    cursor.ringRadius += (targetR - cursor.ringRadius) * (1 - Math.exp(-dt * 14));

    // 1) 更新并绘制星尘光轨
    for (var i = trail.length - 1; i >= 0; i--) {
      trail[i].age += dt;
      if (trail[i].age >= trail[i].maxAge) {
        trail.splice(i, 1);
      }
    }
    if (trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var t = 1; t < trail.length; t++) {
        var p0 = trail[t - 1];
        var p1 = trail[t];
        var life = 1 - p1.age / p1.maxAge;
        if (life <= 0) continue;
        var ratio = t / trail.length;
        // 三层金属光轨：暗铜外晕 → 鎏金主线 → 香槟金细芯，更细更克制
        ctx.strokeStyle = rgba(palette.bronzeRgb, life * ratio * 0.4);
        ctx.lineWidth = Math.max(0.75, life * ratio * 3.0);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = rgba(palette.rgb, life * ratio * 0.34);
        ctx.lineWidth = Math.max(0.55, life * ratio * 1.55);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = rgba(palette.champagneRgb, life * ratio * 0.16);
        ctx.lineWidth = Math.max(0.4, life * ratio * 0.7);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) 更新并绘制游离星尘微粒
    for (var m = motes.length - 1; m >= 0; m--) {
      var pt = motes[m];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        motes.splice(m, 1);
        continue;
      }
      pt.vx *= Math.exp(-dt * 2.2);
      pt.vy *= Math.exp(-dt * 2.2);
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    if (motes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var m2 = 0; m2 < motes.length; m2++) {
        var mp = motes[m2];
        var ml = 1 - mp.age / mp.maxAge;
        var col = mp.tone === 0 ? palette.champagneRgb : (mp.tone === 1 ? palette.rgb : palette.secRgb);
        ctx.fillStyle = rgba(col, ml * 0.58);
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, mp.r * (0.4 + ml * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3) 绘制鼠标星盘光晕与微准星
    if (cursor.alpha > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 柔和跟随光晕：香槟金内芯 → 鎏金过渡 → 暗铜消散，降低刺眼峰值
      var auraR = 32;
      var grad = ctx.createRadialGradient(cursor.rx, cursor.ry, 0, cursor.rx, cursor.ry, auraR);
      grad.addColorStop(0, rgba(palette.champagneRgb, 0.15 * cursor.alpha));
      grad.addColorStop(0.4, rgba(palette.rgb, 0.075 * cursor.alpha));
      grad.addColorStop(1, rgba(palette.bronzeRgb, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cursor.rx, cursor.ry, auraR, 0, Math.PI * 2);
      ctx.fill();

      // 暗铜静止外圈 + 旋转香槟虚线星环，线条更细
      ctx.translate(cursor.rx, cursor.ry);
      ctx.strokeStyle = rgba(palette.bronzeRgb, 0.5 * cursor.alpha);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, cursor.ringRadius + 1.6, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(cursor.angle);
      ctx.strokeStyle = rgba(palette.secRgb, 0.34 * cursor.alpha);
      ctx.lineWidth = 0.85;
      ctx.setLineDash([4.5, 5.5]);
      ctx.beginPath();
      ctx.arc(0, 0, cursor.ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3 个香槟金星轨小刻度点
      ctx.fillStyle = rgba(palette.champagneRgb, 0.62 * cursor.alpha);
      for (var k = 0; k < 3; k++) {
        var ka = (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(ka) * cursor.ringRadius, Math.sin(ka) * cursor.ringRadius, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 3b) 宿主模式交互区星盘光标叠加（纯视觉叠加：系统箭头保持不变，不隐藏任何系统指针）
    // 独立保存/还原画布状态，避免受星环旋转影响；位置跟随平滑后的光标坐标，受 alpha 淡入淡出控制
    if (cursor.alpha > 0.02 && window.__XG_ENV__ && cursor.interactive && hostCursorReady && hostCursorImg) {
      var hcSize = HOST_CURSOR_DRAW_SIZE;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = cursor.alpha * 0.94; // 略微收敛叠加亮度，与系统箭头并存更自然
      ctx.translate(cursor.rx, cursor.ry);
      ctx.drawImage(hostCursorImg, -hcSize / 2, -hcSize / 2, hcSize, hcSize);
      ctx.restore();
    }

    // 4) 更新并绘制分层点击特效
    for (var c = clicks.length - 1; c >= 0; c--) {
      var fx = clicks[c];
      fx.age += dt;
      if (fx.age >= fx.maxAge) {
        clicks.splice(c, 1);
        continue;
      }

      var p = fx.age / fx.maxAge;
      var easeOut = 1 - Math.pow(1 - p, 3);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 核心瞬闪：香槟金 → 香槟高光 → 鎏金 → 暗铜消散（替代刺眼纯白峰值）
      if (p < 0.28) {
        var flashLife = 1 - p / 0.28;
        var flashR = 7 + (1 - flashLife) * 26;
        var fGrad = ctx.createRadialGradient(fx.x, fx.y, 0, fx.x, fx.y, flashR);
        fGrad.addColorStop(0, rgba(palette.champagneRgb, 0.52 * flashLife));
        fGrad.addColorStop(0.4, rgba(palette.secRgb, 0.3 * flashLife));
        fGrad.addColorStop(0.74, rgba(palette.rgb, 0.14 * flashLife));
        fGrad.addColorStop(1, rgba(palette.bronzeRgb, 0));
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, flashR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 主扩散光波：暗铜外晕 + 鎏金细主线
      var mainR = 10 + easeOut * 66;
      var mainAlpha = (1 - p) * 0.62;
      ctx.strokeStyle = rgba(palette.bronzeRgb, (1 - p) * 0.5);
      ctx.lineWidth = Math.max(1.4, (1 - p) * 4.2);
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, mainR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(palette.rgb, mainAlpha);
      ctx.lineWidth = Math.max(0.7, (1 - p) * 2.1);
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, mainR, 0, Math.PI * 2);
      ctx.stroke();

      // 次级延迟符文虚线环
      if (p > 0.08) {
        var p2 = (p - 0.08) / 0.92;
        var ease2 = 1 - Math.pow(1 - p2, 2.4);
        var runeR = 6 + ease2 * 44;
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.rot + p2 * 1.4);
        ctx.strokeStyle = rgba(palette.secRgb, (1 - p2) * 0.46);
        ctx.lineWidth = 1.05;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, runeR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 放射星火
      for (var s = 0; s < fx.sparks.length; s++) {
        var sp = fx.sparks[s];
        sp.age += dt;
        if (sp.age >= sp.maxAge) continue;
        var sl = 1 - sp.age / sp.maxAge;
        var drag = Math.exp(-dt * 4.5);
        sp.vx *= drag;
        sp.vy *= drag;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        var spd = Math.hypot(sp.vx, sp.vy) || 1;
        var nx = sp.vx / spd;
        var ny = sp.vy / spd;
        var tail = sp.len * sl;
        ctx.strokeStyle = rgba(sp.sec ? palette.champagneRgb : palette.rgb, sl * 0.82);
        ctx.lineWidth = Math.max(0.6, 1.6 * sl);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - nx * tail, sp.y - ny * tail);
        ctx.stroke();
      }

      // 微型旋转晶屑
      for (var sh = 0; sh < fx.shards.length; sh++) {
        var q = fx.shards[sh];
        q.age += dt;
        if (q.age >= q.maxAge) continue;
        var ql = 1 - q.age / q.maxAge;
        q.vx *= Math.exp(-dt * 2.8);
        q.vy = q.vy * Math.exp(-dt * 2.4) + 120 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.rot += q.rotSpd * dt;

        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        var sz = q.size * (0.45 + ql * 0.55);
        // 晶屑：香槟金面 + 暗铜细边
        ctx.fillStyle = rgba(palette.champagneRgb, ql * 0.6);
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.58, 0);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.58, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(palette.bronzeRgb, ql * 0.6);
        ctx.lineWidth = 0.6;
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    // 独立模式：星环重新可见后撤下 CSS 静态星盘指针，由画布动态星环接管
    restoreDynamicCursorIfReady();
  }

  // ---- 退出程序：玻璃碎裂与坠落动画 ----
  function buildShatterGeometry(w, h) {
    var cx = w * 0.5;
    var cy = h * 0.5;
    var maxR = Math.hypot(cx, cy) * 1.12;
    var rayCount = 12;
    var ringFracs = [0.15, 0.33, 0.57, 0.88, 1.18];

    // 生成带锯齿偏移的放射射线节点矩阵 [ringIdx][rayIdx]
    var angles = [];
    for (var i = 0; i < rayCount; i++) {
      angles.push((i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22);
    }
    angles.sort(function (a, b) { return a - b; });

    var rings = [];
    for (var r = 0; r < ringFracs.length; r++) {
      var pts = [];
      for (var j = 0; j < rayCount; j++) {
        var ang = angles[j] + (Math.random() - 0.5) * (r === 0 ? 0.08 : 0.14);
        var dist = maxR * ringFracs[r] * (r === ringFracs.length - 1 ? 1.0 : (0.84 + Math.random() * 0.32));
        pts.push({
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist
        });
      }
      rings.push(pts);
    }

    // 生成裂纹折线（供扩散阶段绘制发光裂纹）
    var crackLines = [];
    for (var ri = 0; ri < rayCount; ri++) {
      var line = [{ x: cx, y: cy }];
      for (var rk = 0; rk < rings.length; rk++) {
        line.push(rings[rk][ri]);
      }
      crackLines.push(line);
    }

    // 环状连接裂纹
    var arcLines = [];
    for (var ra = 0; ra < rings.length - 1; ra++) {
      for (var rb = 0; rb < rayCount; rb++) {
        var nextB = (rb + 1) % rayCount;
        // 轻微随机跳过最外环少量连线，更自然
        if (ra === rings.length - 2 && Math.random() < 0.2) continue;
        arcLines.push([rings[ra][rb], rings[ra][nextB]]);
      }
    }

    // 生成闭合玻璃碎片多边形
    var shards = [];
    function pushShard(poly, ringIdx) {
      var sx = 0;
      var sy = 0;
      for (var pi = 0; pi < poly.length; pi++) {
        sx += poly[pi].x;
        sy += poly[pi].y;
      }
      sx /= poly.length;
      sy /= poly.length;

      var dx = sx - cx;
      var dy = sy - cy;
      var dist = Math.hypot(dx, dy) || 1;
      var nx = dx / dist;
      var ny = dy / dist;

      // 中心碎片爆开更猛、略早松动
      var centerFactor = Math.max(0.28, 1 - dist / maxR);
      var blast = (120 + Math.random() * 190) * centerFactor + (ringIdx === 0 ? 110 : 0);

      shards.push({
        pts: poly,
        cx: sx,
        cy: sy,
        x: 0,
        y: 0,
        vx: nx * blast + (Math.random() - 0.5) * 90,
        vy: ny * blast * 0.7 - (45 + Math.random() * 140) * centerFactor,
        gravity: 1680 + Math.random() * 680,
        rot: 0,
        rotVel: (Math.random() - 0.5) * (2.6 + centerFactor * 3.4),
        tilt: 0,
        tiltVel: (Math.random() - 0.5) * (2.2 + centerFactor * 3.0),
        delay: ringIdx * 0.028 + Math.random() * 0.055,
        glintPhase: Math.random() * Math.PI * 2,
        opacity: 1
      });
    }

    for (var s = 0; s < rayCount; s++) {
      var ns = (s + 1) % rayCount;
      // 中心三角扇片
      pushShard([{ x: cx, y: cy }, rings[0][s], rings[0][ns]], 0);
      // 外圈四边形碎片
      for (var k = 0; k < rings.length - 1; k++) {
        pushShard([rings[k][s], rings[k + 1][s], rings[k + 1][ns], rings[k][ns]], k + 1);
      }
    }

    return {
      cx: cx,
      cy: cy,
      maxR: maxR,
      crackLines: crackLines,
      arcLines: arcLines,
      shards: shards
    };
  }

  function captureLiveScene() {
    var snap = document.createElement('canvas');
    var snapScale = Math.min(window.devicePixelRatio || 1, FX_DPR_MAX);
    snap.width = Math.max(1, Math.round(vw * snapScale));
    snap.height = Math.max(1, Math.round(vh * snapScale));
    var sctx = snap.getContext('2d');
    if (!sctx) return snap;

    // 以 CSS 像素坐标绘制，按 snapScale 采样保证 HiDPI 下碎屏画面清晰度
    sctx.scale(snapScale, snapScale);

    sctx.fillStyle = '#060609';
    sctx.fillRect(0, 0, vw, vh);

    var glCanvas = document.querySelector('#canvas-container canvas');
    if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
      try {
        sctx.drawImage(glCanvas, 0, 0, vw, vh);
      } catch (err) {
        // 忽略偶发跨域/上下文异常，回退暗金渐变
        var bg = sctx.createRadialGradient(vw * 0.5, vh * 0.5, 20, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.65);
        bg.addColorStop(0, rgba(palette.rgb, 0.35));
        bg.addColorStop(1, '#050508');
        sctx.fillStyle = bg;
        sctx.fillRect(0, 0, vw, vh);
      }
    }
    return snap;
  }

  function notifyHostExitDone(isHostExit) {
    // 仅宿主发起的碎屏退出才通知宿主收尾；独立浏览器预览不发送，避免页面脚本可驱动宿主退出
    // hostExitNotified 保证同一次退出只发送一次 exitShatterDone
    if (!isHostExit || hostExitNotified) return;
    hostExitNotified = true;
    try {
      var w = window.chrome && window.chrome.webview;
      if (w && typeof w.postMessage === 'function') {
        w.postMessage({ type: 'exitShatterDone' });
      }
    } catch (err) {
      // 忽略
    }
  }

  function drawCrackPath(lines, maxRadius, cx, cy, glowAlpha, lineWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, maxRadius), 0, Math.PI * 2);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    function strokeLines(style, width) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i];
        ctx.beginPath();
        ctx.moveTo(ln[0].x, ln[0].y);
        for (var p = 1; p < ln.length; p++) ctx.lineTo(ln[p].x, ln[p].y);
        ctx.stroke();
      }
    }

    // 三层金属裂纹：暗铜外晕 → 鎏金辉光 → 香槟金核心细裂纹（替代刺眼纯白）
    strokeLines(rgba(palette.bronzeRgb, glowAlpha * 0.46), lineWidth * 5.0);
    strokeLines(rgba(palette.rgb, glowAlpha * 0.62), lineWidth * 3.0);
    strokeLines(rgba(palette.secRgb, Math.min(1, glowAlpha) * 0.55), lineWidth * 1.65);
    strokeLines(rgba(palette.champagneRgb, Math.min(1, glowAlpha)), lineWidth);

    ctx.restore();
  }

  function updateAndDrawShatter(dt) {
    if (!shatter || !shatter.active) return;

    shatter.time += dt;
    var t = shatter.time;
    var T_CRACK = 0.38;   // 裂纹从中心扩散
    var T_HOLD = 0.56;    // 短暂定格蓄力
    var T_TOTAL = 1.66;   // 碎片坠落淡出结束

    var geo = shatter.geo;
    ctx.clearRect(0, 0, vw, vh);

    if (t < T_HOLD) {
      // Phase 1 & 2: 裂纹扩散 + 短暂定格蓄力
      var crackP = Math.min(1, t / T_CRACK);
      var crackEase = 1 - Math.pow(1 - crackP, 2.2);
      var holdP = t > T_CRACK ? (t - T_CRACK) / (T_HOLD - T_CRACK) : 0;

      // 冲击微震
      var shakeAmp = t < T_CRACK ? (1 - crackP) * 6.5 : holdP * 2.2;
      var sx = (Math.random() - 0.5) * shakeAmp * 2;
      var sy = (Math.random() - 0.5) * shakeAmp * 2;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.drawImage(shatter.snap, 0, 0, vw, vh);

      // 中心初始冲击闪光：香槟金 → 鎏金 → 暗铜，峰值更克制
      var flashAlpha = t < 0.16 ? (1 - t / 0.16) * 0.46 : holdP * 0.15;
      if (flashAlpha > 0.01) {
        var fg = ctx.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, geo.maxR * 0.55);
        fg.addColorStop(0, rgba(palette.champagneRgb, Math.min(0.72, flashAlpha * 1.35)));
        fg.addColorStop(0.3, rgba(palette.rgb, flashAlpha * 0.82));
        fg.addColorStop(0.72, rgba(palette.bronzeRgb, flashAlpha * 0.36));
        fg.addColorStop(1, rgba(palette.bronzeRgb, 0));
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, vw, vh);
      }

      // 放射裂纹 + 环状裂纹
      var radius = geo.maxR * crackEase;
      var glowAlpha = 0.72 + Math.sin(holdP * Math.PI) * 0.28;
      drawCrackPath(geo.crackLines, radius, geo.cx, geo.cy, glowAlpha, 1.9 + holdP * 0.9);
      if (crackP > 0.22) {
        drawCrackPath(geo.arcLines, radius * 0.92, geo.cx, geo.cy, glowAlpha * 0.78, 1.2 + holdP * 0.6);
      }

      // 定格阶段边缘暗角高亮，突出破碎张力（香槟金细边）
      if (holdP > 0) {
        ctx.strokeStyle = rgba(palette.champagneRgb, holdP * 0.17);
        ctx.lineWidth = 3.5;
        ctx.strokeRect(2, 2, vw - 4, vh - 4);
      }
      ctx.restore();
      return;
    }

    // Phase 3: 玻璃碎片爆裂、3D 翻滚坠落并淡出
    var st = t - T_HOLD;
    var fallNorm = Math.min(1, st / (T_TOTAL - T_HOLD));

    // 深邃虚空背底渐隐，露出桌面
    ctx.fillStyle = 'rgba(4, 4, 8, ' + ((1 - fallNorm) * 0.35).toFixed(3) + ')';
    ctx.fillRect(0, 0, vw, vh);

    var anyVisible = false;
    var shards = geo.shards;
    for (var i = 0; i < shards.length; i++) {
      var sh = shards[i];
      var localT = st - sh.delay;
      if (localT < 0) {
        // 尚未脱离的一瞬，原位高亮微颤
        anyVisible = true;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sh.pts[0].x, sh.pts[0].y);
        for (var p0 = 1; p0 < sh.pts.length; p0++) ctx.lineTo(sh.pts[p0].x, sh.pts[p0].y);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(shatter.snap, 0, 0, vw, vh);
        ctx.strokeStyle = rgba(palette.champagneRgb, 0.72);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
        continue;
      }

      sh.vy += sh.gravity * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.rotVel * dt;
      sh.tilt += sh.tiltVel * dt;

      // 平滑淡出（smoothstep），碎片在坠落末段更自然地融入桌面
      var fadeStart = 0.5;
      sh.opacity = localT > fadeStart ? 1 - smoothstep(fadeStart, fadeStart + 0.5, localT) : 1;
      if (sh.opacity <= 0.01) continue;
      if (sh.cy + sh.y > vh + 260) continue;

      anyVisible = true;
      var scaleX = Math.cos(sh.tilt);
      if (Math.abs(scaleX) < 0.08) scaleX = scaleX >= 0 ? 0.08 : -0.08;

      ctx.save();
      ctx.globalAlpha = sh.opacity;
      ctx.translate(sh.cx + sh.x, sh.cy + sh.y);
      ctx.rotate(sh.rot);
      ctx.scale(scaleX, 1);
      ctx.translate(-sh.cx, -sh.cy);

      ctx.beginPath();
      ctx.moveTo(sh.pts[0].x, sh.pts[0].y);
      for (var p = 1; p < sh.pts.length; p++) ctx.lineTo(sh.pts[p].x, sh.pts[p].y);
      ctx.closePath();

      ctx.save();
      ctx.clip();
      ctx.drawImage(shatter.snap, 0, 0, vw, vh);

      // 翻滚时的镜面高光闪过（香槟金，峰值更克制、过渡更柔）
      var glint = Math.max(0, Math.sin(sh.tilt * 2 + sh.glintPhase));
      if (glint > 0.3) {
        var gA = (glint - 0.3) / 0.7;
        ctx.fillStyle = rgba(palette.champagneRgb, gA * gA * 0.22);
        ctx.fillRect(sh.cx - 260, sh.cy - 260, 520, 520);
      }
      ctx.restore();

      // 玻璃断口：暗铜外沿 + 香槟金细亮边
      ctx.strokeStyle = rgba(palette.bronzeRgb, 0.5);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.strokeStyle = rgba(palette.champagneRgb, 0.62);
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.restore();
    }

    if (t >= T_TOTAL || !anyVisible) {
      finishShatter();
    }
  }

  // 碎屏动画收尾：置非活跃、清画布、一次性回调 onDone / exitShatterDone；
  // 独立浏览器预览 650ms 后移除 mj-exiting 并释放状态（仅清理自己这一轮，避免误伤新动画）
  function finishShatter() {
    if (!shatter) return;
    var s = shatter;
    if (s.doneCalled) {
      s.active = false;
      return;
    }
    s.doneCalled = true;
    s.active = false;
    if (exitWatchdogTimer !== null) {
      clearTimeout(exitWatchdogTimer);
      exitWatchdogTimer = null;
    }
    try {
      if (ctx && vw > 0 && vh > 0) ctx.clearRect(0, 0, vw, vh);
    } catch (err) { /* 忽略 */ }
    try {
      if (typeof s.onDone === 'function') s.onDone();
    } catch (err) { /* 忽略 */ }
    // 异常路径下也确保通知宿主（notifyHostExitDone 内部有一次性保护）
    try {
      notifyHostExitDone(s.isHostExit);
    } catch (err) { /* 忽略 */ }
    if (!s.isHostExit) {
      setTimeout(function () {
        if (shatter !== s) return;
        try {
          if (document.body && document.body.classList) document.body.classList.remove('mj-exiting');
        } catch (err) { /* 忽略 */ }
        shatter = null;
        cursor.inside = false;
        cursor.interactive = false;
        cursor.pressed = false;
        cursor.targetAlpha = 0;
        cursor.alpha = 0;
        wakeLoop();
      }, 650);
    }
  }

  // 宿主退出兜底：若 rAF 被挂起或绘制异常，超时后仍强制收尾并通知宿主（宿主兜底 3000ms）
  function armExitWatchdog() {
    if (exitWatchdogTimer !== null) return;
    exitWatchdogTimer = setTimeout(function () {
      exitWatchdogTimer = null;
      if (shatter && shatter.isHostExit && !shatter.doneCalled) finishShatter();
    }, 2400);
  }

  function triggerExitShatter(options) {
    var opts = options || {};
    var isHostExit = !!opts.isHostExit;
    // 碎屏退出最高优先级：先解除全屏暂停状态（动画期间不受暂停影响）
    pauseActive = false;
    pauseCleared = false;
    // 碎屏退出时无论哪种环境都立即恢复系统指针并清理交互区叠加状态
    disableCustomCursor();
    cursor.interactive = false;
    cursor.pressed = false;
    if (shatter && shatter.active) {
      // 预览进行中收到宿主退出：升级为宿主退出，动画结束立即回发 exitShatterDone，避免宿主等兜底超时
      if (isHostExit && !shatter.isHostExit) {
        shatter.isHostExit = true;
        try {
          if (document.body && document.body.classList) document.body.classList.add('mj-exiting');
        } catch (err) { /* 忽略 */ }
        armExitWatchdog();
      }
      wakeLoop();
      return;
    }
    if (!ensureCanvas()) {
      notifyHostExitDone(isHostExit);
      return;
    }
    var snap = captureLiveScene();
    var geo = buildShatterGeometry(vw, vh);

    // 清理运行时残留轨迹与光环
    clearRuntimeFx();

    hostExitNotified = false; // 新一轮退出允许再次通知宿主
    shatter = {
      active: true,
      time: 0,
      snap: snap,
      geo: geo,
      onDone: typeof opts.onDone === 'function' ? opts.onDone : null,
      doneCalled: false,
      isHostExit: isHostExit
    };

    try {
      if (document.body && document.body.classList) document.body.classList.add('mj-exiting');
    } catch (err) { /* 忽略 */ }
    if (isHostExit) armExitWatchdog();
    wakeLoop();
  }

  // 清理运行时残留轨迹、光晕与点击特效（进入全屏暂停或开始碎屏时调用）
  function clearRuntimeFx() {
    trail.length = 0;
    motes.length = 0;
    clicks.length = 0;
    cursor.alpha = 0;
    cursor.targetAlpha = 0;
    cursor.inside = false;
    cursor.interactive = false;
    cursor.pressed = false;
  }

  // ---- 全屏 / 低占用联动（只读取 html 类，不写入）----
  // 全屏应用 + 低占用开启（无 mj-power-off）+ 非碎屏退出：暂停运行时特效更新与绘制
  function isPowerSavingPause() {
    var root = document.documentElement;
    if (!root || !root.classList) return false;
    if (isExiting()) return false; // 碎屏退出优先级最高，不受暂停影响
    return root.classList.contains('mj-fullscreen-app') && !root.classList.contains('mj-power-off');
  }

  // 监听 html 类变化（宿主 preload 切换 mj-fullscreen-app、index.html 切换 mj-power-off）：
  // 仅用于从暂停态退出时唤醒循环；不修改类本身
  function watchPauseClasses() {
    try {
      var root = document.documentElement;
      if (!root || typeof MutationObserver !== 'function') return;
      var mo = new MutationObserver(function () {
        if (pauseActive && !isPowerSavingPause()) {
          pauseActive = false;
          wakeLoop();
        }
      });
      mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    } catch (err) {
      // 忽略
    }
  }

  // ---- 主循环（空闲时自动休眠以节省 CPU）----
  function tick(ts) {
    rafId = null;
    if (!ensureCanvas()) return;

    if (shatter && shatter.active) {
      // 碎屏退出动画优先级最高：保持全帧率流畅播放，不受全屏节能暂停影响
      pauseActive = false;
      pauseCleared = false;
      var dtS = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      lastDrawTs = ts;
      try {
        updateAndDrawShatter(dtS);
      } catch (err) {
        // 异常兜底：立即收尾并通知宿主，避免宿主苦等 3000ms 兜底
        finishShatter();
      }
    } else if (isPowerSavingPause()) {
      // 全屏应用 + 低占用：跳过运行时特效的更新与绘制；清掉一次残留像素后休眠，
      // 由 mj-fullscreen-state 事件 / html 类变化 / 新输入经 wakeLoop() 唤醒
      pauseActive = true;
      if (!pauseCleared) {
        pauseCleared = true;
        try {
          ctx.clearRect(0, 0, vw, vh);
        } catch (err) { /* 忽略 */ }
        clearRuntimeFx();
      }
      lastTs = ts;
      lastDrawTs = 0;
      return;
    } else {
      pauseActive = false;
      if (pauseCleared) {
        // 从暂停恢复：重置平滑位置与透明度，丢弃暂停期间累积的轨迹，避免长线与跳变
        pauseCleared = false;
        trail.length = 0;
        motes.length = 0;
        clicks.length = 0;
        cursor.alpha = 0;
        cursor.rx = cursor.x;
        cursor.ry = cursor.y;
        lastTs = ts;
        lastDrawTs = 0;
      }
      // 运行时轨迹/点击特效限帧约 30fps，降低移动期 CPU 填充开销
      if (hasActiveFx() && lastDrawTs && ts - lastDrawTs < RUNTIME_FRAME_MS) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      lastDrawTs = ts;
      ctx.clearRect(0, 0, vw, vh);
      updateAndDrawRuntime(dt);
    }

    if (hasActiveFx()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  // ---- 首次使用引导卡片 ----
  var ONBOARD_STORAGE_KEY = 'mj_onboard_done_v2';
  var onboardSteps = [
    {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" opacity="0.45"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M3 12h18"/></svg>',
      title: '拖动旋转 · 探索星仪',
      desc: '在桌面空白处按住鼠标左键拖动，即可自由旋转 3D 秘境星仪与神圣几何法阵，切换不同观赏视角。'
    },
    {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/></svg>',
      title: '滚轮缩放 · 四境流光',
      desc: '在桌面滚动滚轮可平滑拉近或拉远；随鼠标移动与点击将触发与当前主题联动的光轨、波纹与晶屑特效。'
    },
    {
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="14" rx="3"/><path d="M8 21h8M12 18v3M14 11h4M16 9v4" opacity="0.85"/></svg>',
      title: '控制台与系统托盘',
      desc: '将鼠标移至屏幕右下角可唤醒控制台（切换主题、圆环、辉光与导出）；通过右下角托盘图标可设置开机自启或退出。'
    }
  ];
  var onboardEl = null;
  var onboardIdx = 0;
  var onboardStepTimer = null;

  function buildOnboard() {
    if (onboardEl) return onboardEl;
    onboardEl = document.createElement('div');
    onboardEl.id = 'mj-onboard';
    onboardEl.setAttribute('role', 'dialog');
    onboardEl.setAttribute('aria-modal', 'true');
    onboardEl.setAttribute('aria-label', '秘境星仪快速上手引导');
    onboardEl.innerHTML =
      '<div class="mj-ob-card">' +
      '  <div class="mj-ob-header">' +
      '    <span class="mj-ob-badge"><span class="mj-ob-dot"></span><span id="mj-ob-step-label">快速上手 · 1 / 3</span></span>' +
      '    <button type="button" class="mj-ob-skip" id="mj-ob-skip">跳过引导</button>' +
      '  </div>' +
      '  <div class="mj-ob-body" id="mj-ob-body">' +
      '    <div class="mj-ob-icon" id="mj-ob-icon"></div>' +
      '    <div>' +
      '      <div class="mj-ob-title" id="mj-ob-title"></div>' +
      '      <div class="mj-ob-desc" id="mj-ob-desc"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="mj-ob-footer">' +
      '    <div class="mj-ob-dots" id="mj-ob-dots"></div>' +
      '    <div class="mj-ob-actions">' +
      '      <button type="button" class="mj-ob-btn-ghost" id="mj-ob-prev">上一步</button>' +
      '      <button type="button" class="mj-ob-btn-primary" id="mj-ob-next">下一步</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(onboardEl);

    var dotsWrap = onboardEl.querySelector('#mj-ob-dots');
    for (var i = 0; i < onboardSteps.length; i++) {
      (function (idx) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'mj-ob-step-dot';
        dot.setAttribute('aria-label', '第 ' + (idx + 1) + ' 步');
        dot.addEventListener('click', function () { renderOnboardStep(idx); });
        dotsWrap.appendChild(dot);
      })(i);
    }

    onboardEl.querySelector('#mj-ob-skip').addEventListener('click', function () { hideOnboard(true); });
    onboardEl.querySelector('#mj-ob-prev').addEventListener('click', function () {
      if (onboardIdx > 0) renderOnboardStep(onboardIdx - 1);
    });
    onboardEl.querySelector('#mj-ob-next').addEventListener('click', function () {
      if (onboardIdx < onboardSteps.length - 1) {
        renderOnboardStep(onboardIdx + 1);
      } else {
        hideOnboard(true);
      }
    });

    return onboardEl;
  }

  function renderOnboardStep(idx) {
    if (!onboardEl) return;
    onboardIdx = Math.max(0, Math.min(onboardSteps.length - 1, idx));
    var body = onboardEl.querySelector('#mj-ob-body');
    body.classList.add('mj-ob-switching');
    // 取消上一次未触发的切换定时器，快速连点时只在回调内按最新 onboardIdx 渲染一次
    if (onboardStepTimer !== null) {
      clearTimeout(onboardStepTimer);
      onboardStepTimer = null;
    }

    onboardStepTimer = setTimeout(function () {
      onboardStepTimer = null;
      if (!onboardEl) return;
      var step = onboardSteps[onboardIdx];
      onboardEl.querySelector('#mj-ob-step-label').textContent =
        '快速上手 · ' + (onboardIdx + 1) + ' / ' + onboardSteps.length;
      onboardEl.querySelector('#mj-ob-icon').innerHTML = step.icon;
      onboardEl.querySelector('#mj-ob-title').textContent = step.title;
      onboardEl.querySelector('#mj-ob-desc').textContent = step.desc;

      var prevBtn = onboardEl.querySelector('#mj-ob-prev');
      var nextBtn = onboardEl.querySelector('#mj-ob-next');
      prevBtn.style.visibility = onboardIdx === 0 ? 'hidden' : 'visible';
      nextBtn.textContent = onboardIdx === onboardSteps.length - 1 ? '开始探索' : '下一步';

      var dots = onboardEl.querySelectorAll('.mj-ob-step-dot');
      for (var d = 0; d < dots.length; d++) {
        dots[d].classList.toggle('active', d === onboardIdx);
      }
      body.classList.remove('mj-ob-switching');
    }, 90);
  }

  function showOnboard(startIdx) {
    buildOnboard();
    renderOnboardStep(typeof startIdx === 'number' ? startIdx : 0);
    requestAnimationFrame(function () {
      if (onboardEl) {
        onboardEl.classList.add('mj-onboard-visible');
        var focusTarget = onboardEl.querySelector('#mj-ob-next') || onboardEl.querySelector('#mj-ob-skip');
        if (focusTarget && typeof focusTarget.focus === 'function') {
          try { focusTarget.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
        }
      }
    });
  }

  function hideOnboard(markDone) {
    if (onboardStepTimer !== null) {
      clearTimeout(onboardStepTimer);
      onboardStepTimer = null;
    }
    if (onboardEl) {
      onboardEl.classList.remove('mj-onboard-visible');
      if (document.activeElement && onboardEl.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    }
    if (markDone) {
      try { localStorage.setItem(ONBOARD_STORAGE_KEY, '1'); } catch (err) { /* 忽略 */ }
    }
  }

  // ---- 初始化与事件绑定 ----
  function init() {
    ensureCanvas();
    // 写入默认主题的 CSS 变量与星盘光标（含宿主交互区星盘位图预加载），不依赖外部先调用 setTheme
    applyThemePalette(currentThemeKey);
    window.addEventListener('resize', resizeCanvas);
    // 宿主全屏状态变化（preload 派发）：立即唤醒；若已退出暂停态，下一帧即恢复绘制
    window.addEventListener('mj-fullscreen-state', function () {
      pauseActive = false;
      wakeLoop();
    });
    // 监听 html 类变化（mj-fullscreen-app / mj-power-off），只读不写，用于暂停恢复时及时唤醒
    watchPauseClasses();

    // 绑定主题切换联动
    document.querySelectorAll('.theme-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyThemePalette(btn.dataset.theme);
      });
    });

    // 绑定控制台标题栏「?」重播引导按钮
    var guideBtn = document.getElementById('btn-guide');
    if (guideBtn) {
      guideBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        showOnboard(0);
      });
    }

    // 独立浏览器环境下的真实指针事件；宿主环境由 preload.js 转发 cursor / clickEffect，
    // 且宿主的 CDP 合成事件会再次触发 pointerdown，必须避免与宿主消息重复触发点击特效
    if (!window.__XG_ENV__) {
      window.addEventListener('pointermove', function (e) {
        // 独立浏览器模式：指针进入并移动时启用自定义星盘光标（宿主模式永不启用）
        enableCustomCursor();
        onCursorInput(e.clientX, e.clientY, true);
      }, { passive: true });
      document.addEventListener('pointerleave', releaseCustomCursor, { passive: true });
      document.addEventListener('mouseleave', releaseCustomCursor, { passive: true });
      document.documentElement.addEventListener('mouseleave', releaseCustomCursor, { passive: true });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden || document.visibilityState === 'hidden') {
          releaseCustomCursor();
        }
      });
      window.addEventListener('pagehide', releaseCustomCursor);
      window.addEventListener('beforeunload', releaseCustomCursor);
      window.addEventListener('pointerdown', function (e) {
        if (isExiting()) return;
        enableCustomCursor();
        cursor.pressed = true;
        onCursorInput(e.clientX, e.clientY, true);
        spawnClickEffect(e.clientX, e.clientY);
      }, { passive: true });
      window.addEventListener('pointerup', function (e) {
        cursor.pressed = false;
        // 拖拽到窗口外松手时 pointer capture 可能抑制 leave 事件，主动恢复系统指针
        if (isPointerOutsideOrUnfocused(e)) releaseCustomCursor();
      }, { passive: true });
      window.addEventListener('pointercancel', function (e) {
        cursor.pressed = false;
        if (isPointerOutsideOrUnfocused(e)) releaseCustomCursor();
      }, { passive: true });
    }
    // 窗口失焦时重置按下状态，避免 pointerup 丢失导致星环永久加速/循环无法静置休眠；
    // 独立浏览器模式同时移除自定义光标类，恢复系统指针
    window.addEventListener('blur', function () {
      cursor.pressed = false;
      updatePointer(0, 0, false);
      if (!window.__XG_ENV__) {
        releaseCustomCursor();
      }
    }, { passive: true });

    // 独立浏览器预览退出碎屏动画快捷键：Ctrl+Shift+E
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey && e.shiftKey && (e.key === 'E' || e.key === 'e')) {
        e.preventDefault();
        triggerExitShatter({ isHostExit: false });
      }
    });

    // 引导卡片 Esc 关闭（仅可见时响应）
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && onboardEl && onboardEl.classList.contains('mj-onboard-visible')) {
        hideOnboard(true);
      }
    });

    // 仅首次启动时温和呈现引导卡片（localStorage 去重；冒烟测试在截图前通过 API 隐藏）
    var done = false;
    try { done = localStorage.getItem(ONBOARD_STORAGE_KEY) === '1'; } catch (err) { /* 忽略 */ }
    if (!done) {
      setTimeout(function () { showOnboard(0); }, 1100);
    }
  }

  // 对外暴露 API 供 preload.js / 宿主 / 调试调用
  window.__MJ_FX__ = {
    onCursor: onCursorInput,
    onClick: spawnClickEffect,
    setTheme: applyThemePalette,
    triggerExitShatter: triggerExitShatter,
    showOnboarding: showOnboard,
    hideOnboarding: hideOnboard,
    // 归一化指针 { x, y, inside }（[-1,1]，原点为视口中心），供 3D 场景视差读取
    pointer: pointerState
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
