#!/usr/bin/env node
// 秘境星仪 — 高分屏自定义光标生成器（零依赖，仅使用 Node 内置 fs / path）
//
// 生成 native/cursors/ 下的多分辨率 Windows 光标：
//   - arrow.cur：标准箭头指针，32/48/64 三档 32bpp BGRA + AND mask，热区严格位于箭尖 (0,0)
//   - hand.cur ：手型指针（食指伸出指向左上），热区由设计几何计算，精确落在食指尖端
//   - arrow.svg / hand.svg：同一解析几何的矢量参考版，便于与 app/fx.js 的星盘光标核对
//
// 设计语言「黑曜鎏金」：外缘深色描边 + 纤细鎏金渐变描边（香槟金 → 鎏金 → 暗铜）
// + 极暗黑曜石内芯 + 尖端香槟金高光 + 轻微内阴影；使用有向距离场（SDF）解析几何，
// 每像素 8×8 超采样抗锯齿，输出直通 alpha（非预乘）。
//
// 用法：
//   node scripts/gen-cursors.js                 生成并自检 .cur / .svg
//   node scripts/gen-cursors.js --check         仅校验磁盘文件与最新几何一致（不改写文件）
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'native', 'cursors');
const SIZES = [32, 48, 64];

// ---- 调色板（与 app/fx.js 的「黑曜鎏金」香槟金 → 鎏金 → 暗铜层级一致）----
const PALETTE = {
  champagneLight: [246, 232, 198], // #F6E8C6 尖端受光高光
  champagne: [241, 220, 174],      // #F1DCAE 香槟金
  champagneSoft: [233, 210, 162],  // #E9D2A2
  gold: [210, 167, 80],            // #D2A750 鎏金
  goldDeep: [201, 154, 69],        // #C99A45
  bronze: [122, 90, 44],           // #7A5A2C 暗铜
  bronzeDeep: [107, 77, 36],       // #6B4D24
  obsidianHi: [24, 20, 38],        // 黑曜石内芯左上（近黑带冷紫）
  obsidianMid: [12, 10, 19],
  obsidianLo: [6, 5, 10],
  outlineHi: [13, 11, 20],         // 外缘深色描边（左上略亮）
  outlineLo: [4, 3, 8],
  groove: [5, 4, 9]                // 指缝暗槽
};

const GOLD_STOPS = [
  [0.00, PALETTE.champagneLight],
  [0.16, PALETTE.champagne],
  [0.34, PALETTE.champagneSoft],
  [0.56, PALETTE.gold],
  [0.78, PALETTE.goldDeep],
  [0.92, PALETTE.bronze],
  [1.00, PALETTE.bronzeDeep]
];

// ---- 基础数学 / 颜色工具 ----
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
function mixRgb(a, b, t) {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
function rampRgb(stops, t) {
  const x = clamp01(t);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x <= b[0]) return mixRgb(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
  }
  return stops[stops.length - 1][1];
}
function rgbCss(c) {
  return 'rgb(' + Math.round(c[0]) + ' ' + Math.round(c[1]) + ' ' + Math.round(c[2]) + ')';
}
function hexCss(c) {
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// ---- 有向距离场（SDF）基元（像素单位，沿 x 向右 / y 向下）----
function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}
function sdCapsule(px, py, ax, ay, bx, by, r) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay || 1;
  const h = clamp((pax * bax + pay * bay) / denom, 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}
function sdRoundBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
// 多项式平滑并集：让手指/掌部连接处呈现圆润金属过渡
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function sdPolygon(px, py, pts) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j].x;
    const ay = pts[j].y;
    const bx = pts[i].x;
    const by = pts[i].y;
    const ex = bx - ax;
    const ey = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
    const dx = wx - ex * t;
    const dy = wy - ey * t;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
    if ((ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

// ---- 几何定义（归一化坐标，按尺寸缩放；描边宽度为像素单位）----

// 箭头：箭尖严格在 (0,0)，经典指针带尾部缺口；偏纤细克制，32px 仍锐利
const ARROW_POLY = [
  [0.0, 0.0],     // 箭尖（热区）
  [0.0, 0.66],    // 左翼下角
  [0.16, 0.52],   // 尾部左缺口
  [0.30, 0.86],   // 尾部左下
  [0.42, 0.81],   // 尾部右下
  [0.28, 0.47],   // 尾部右缺口
  [0.50, 0.47]    // 右翼角
];

// 手型：食指伸出指向左上，三根蜷曲手指形成指节弧线，拇指在左下方
const HAND_SPEC = {
  tip: { x: 0.24, y: 0.06 }, // 食指尖端顶点（= 热区）
  prims: [
    { k: 'capsule', ax: 0.24, ay: 0.145, bx: 0.275, by: 0.44, r: 0.085 }, // 食指
    { k: 'roundbox', cx: 0.55, cy: 0.68, hw: 0.26, hh: 0.23, r: 0.15 },    // 掌部
    { k: 'capsule', ax: 0.47, ay: 0.415, bx: 0.49, by: 0.56, r: 0.1 },     // 蜷指 1
    { k: 'capsule', ax: 0.615, ay: 0.435, bx: 0.625, by: 0.57, r: 0.096 }, // 蜷指 2
    { k: 'capsule', ax: 0.745, ay: 0.49, bx: 0.73, by: 0.61, r: 0.088 },   // 蜷指 3
    { k: 'capsule', ax: 0.36, ay: 0.665, bx: 0.155, by: 0.555, r: 0.082 }  // 拇指
  ],
  creases: [
    { ax: 0.362, ay: 0.39, bx: 0.392, by: 0.545, r: 0.011 },  // 食指与蜷指间指缝
    { ax: 0.542, ay: 0.36, bx: 0.555, by: 0.555, r: 0.011 },  // 蜷指 1/2 指缝
    { ax: 0.678, ay: 0.42, bx: 0.682, by: 0.58, r: 0.01 },    // 蜷指 2/3 指缝
    { ax: 0.335, ay: 0.6, bx: 0.405, by: 0.735, r: 0.011 }    // 掌部拇指折痕
  ]
};

function makeGeometry(kind, S) {
  // 描边宽度随尺寸轻微缩放：小尺寸保持至少 1px 线宽，大尺寸避免过胖
  const outerW = Math.max(0.9, 0.034 * S); // 外缘深色描边厚度（多边形外侧）
  const rimW = Math.max(1.05, 0.038 * S);  // 鎏金描边厚度（多边形内侧）
  if (kind === 'arrow') {
    const pts = ARROW_POLY.map((p) => ({ x: p[0] * S, y: p[1] * S }));
    return {
      kind: kind,
      S: S,
      outerW: outerW,
      rimW: rimW,
      tip: { x: 0, y: 0 },
      gradX: 0.3,
      gradY: 0.95,
      gradLen: 0.95,
      sdf: (x, y) => sdPolygon(x, y, pts),
      creaseSdf: null,
      creaseW: 0
    };
  }
  // 手型：基元按 S 缩放后平滑并集
  const prims = HAND_SPEC.prims.map((p) => {
    if (p.k === 'capsule') {
      return {
        k: 'capsule',
        ax: p.ax * S, ay: p.ay * S, bx: p.bx * S, by: p.by * S, r: p.r * S
      };
    }
    return {
      k: 'roundbox',
      cx: p.cx * S, cy: p.cy * S, hw: p.hw * S, hh: p.hh * S, r: p.r * S
    };
  });
  const smoothK = 0.03 * S;
  const creases = HAND_SPEC.creases.map((c) => ({
    ax: c.ax * S, ay: c.ay * S, bx: c.bx * S, by: c.by * S, r: Math.max(0.55, c.r * S)
  }));
  const creaseW = Math.max(0.55, 0.0105 * S);
  return {
    kind: kind,
    S: S,
    outerW: outerW,
    rimW: rimW,
    tip: { x: HAND_SPEC.tip.x * S, y: HAND_SPEC.tip.y * S },
    gradX: 0.35,
    gradY: 0.9,
    gradLen: 0.95,
    sdf: (x, y) => {
      let d = Infinity;
      for (let i = 0; i < prims.length; i++) {
        const p = prims[i];
        const dd = p.k === 'capsule'
          ? sdCapsule(x, y, p.ax, p.ay, p.bx, p.by, p.r)
          : sdRoundBox(x, y, p.cx, p.cy, p.hw, p.hh, p.r);
        d = i === 0 ? dd : smin(d, dd, smoothK);
      }
      return d;
    },
    creaseSdf: (x, y) => {
      let d = Infinity;
      for (let i = 0; i < creases.length; i++) {
        const c = creases[i];
        const dd = sdCapsule(x, y, c.ax, c.ay, c.bx, c.by, c.r);
        if (dd < d) d = dd;
      }
      return d;
    },
    creaseW: creaseW
  };
}

// ---- 单像素着色（解析 SDF 分层：外缘深色 → 鎏金细描边 → 黑曜石内芯 + 内阴影 + 尖端高光）----
const LIGHT_X = -0.70710678;
const LIGHT_Y = -0.70710678;

function shadeSample(geo, x, y, d, lit, normal) {
  const S = geo.S;
  const u = x / S;
  const v = y / S;

  // 1) 外缘深色描边：近黑带一丝冷紫，左上略亮、右下压暗
  if (d >= 0) {
    const k = clamp01((u * 0.5 + v * 0.5) * 1.15);
    return mixRgb(PALETTE.outlineHi, PALETTE.outlineLo, 0.25 + 0.75 * k);
  }

  // 2) 鎏金细描边：香槟金 → 鎏金 → 暗铜渐变 + 受光面提亮
  if (d >= -geo.rimW) {
    const t = clamp01((u * geo.gradX + v * geo.gradY) / geo.gradLen);
    let c = rampRgb(GOLD_STOPS, t);
    c = mixRgb(c, PALETTE.champagneLight, 0.32 * lit);
    // 描边外沿略微压暗，增强金属折边感
    const edge = clamp01(d / geo.rimW);
    c = mixRgb(c, PALETTE.bronzeDeep, 0.16 * edge * (1 - lit));
    return c;
  }

  // 3) 黑曜石内芯：左上深紫冷调 → 右下近黑
  const t2 = clamp01((u * 0.55 + v * 0.55) / 0.85);
  let base = t2 < 0.45
    ? mixRgb(PALETTE.obsidianHi, PALETTE.obsidianMid, t2 / 0.45)
    : mixRgb(PALETTE.obsidianMid, PALETTE.obsidianLo, (t2 - 0.45) / 0.55);

  // 轻微内阴影 + 受光侧内缘香槟金高光
  const depth = -d - geo.rimW;
  const edgeProx = 1 - smoothstep(0, 0.055 * S, depth);
  const shadow = edgeProx * (0.55 - 0.35 * lit);
  base = mixRgb(base, [4, 3, 8], shadow * 0.55);
  const hl = edgeProx * (0.25 + 0.75 * lit) * 0.55;
  base = mixRgb(base, PALETTE.champagne, hl);

  // 上方/左上面向光源的柔和金属光泽
  if (normal) {
    const sheen = Math.max(0, normal.x * LIGHT_X + normal.y * LIGHT_Y);
    const band = smoothstep(0.35, 0.95, sheen) * 0.1 * (1 - smoothstep(0, 0.45 * S, depth));
    base = mixRgb(base, PALETTE.champagneSoft, band);
  }

  // 尖端香槟金高光（克制的径向微光）
  const tipDist = Math.hypot(x - geo.tip.x, y - geo.tip.y);
  const glint = Math.exp(-tipDist / (0.11 * S)) * 0.34;
  base = mixRgb(base, PALETTE.champagne, glint);

  // 手型指缝暗槽 + 对侧极细香槟金反光
  if (geo.creaseSdf) {
    const cd = geo.creaseSdf(x, y);
    if (cd < geo.creaseW + 0.7) {
      const groove = 1 - smoothstep(geo.creaseW * 0.35, geo.creaseW, cd);
      base = mixRgb(base, PALETTE.groove, groove * 0.84);
      const glintLine = smoothstep(geo.creaseW + 0.7, geo.creaseW + 0.25, cd) * (1 - groove);
      base = mixRgb(base, PALETTE.champagne, glintLine * 0.12);
    }
  }
  return base;
}

// ---- 光栅化：8×8 超采样 + 逐像素法线估计 ----
const SS = 8;

function renderRgba(kind, S) {
  const geo = makeGeometry(kind, S);
  const out = new Uint8ClampedArray(S * S * 4);
  const eps = 0.45;
  const invSamples = 1 / (SS * SS);

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const cx = px + 0.5;
      const cy = py + 0.5;
      const dc = geo.sdf(cx, cy);

      // 仅对可见像素估计外法线/受光系数（用于描边与内芯高光）
      let lit = 0;
      let normal = null;
      if (dc <= geo.outerW + eps) {
        const nx = geo.sdf(cx + eps, cy) - geo.sdf(cx - eps, cy);
        const ny = geo.sdf(cx, cy + eps) - geo.sdf(cx, cy - eps);
        const len = Math.hypot(nx, ny) || 1;
        normal = { x: nx / len, y: ny / len };
        lit = Math.max(0, normal.x * LIGHT_X + normal.y * LIGHT_Y);
      }

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let hits = 0;
      for (let j = 0; j < SS; j++) {
        const sy = py + (j + 0.5) / SS;
        for (let i = 0; i < SS; i++) {
          const sx = px + (i + 0.5) / SS;
          const d = geo.sdf(sx, sy);
          if (d > geo.outerW) continue;
          const col = shadeSample(geo, sx, sy, d, lit, normal);
          sr += col[0];
          sg += col[1];
          sb += col[2];
          hits++;
        }
      }
      const idx = (py * S + px) * 4;
      if (hits > 0) {
        out[idx] = Math.round(sr / hits);
        out[idx + 1] = Math.round(sg / hits);
        out[idx + 2] = Math.round(sb / hits);
        out[idx + 3] = Math.round((hits * invSamples) * 255);
      }
    }
  }
  return out;
}

// ---- Windows CUR 容器编码 ----
function buildImageData(rgba, w, h) {
  const xorSize = w * h * 4;
  const andRow = ((w + 31) >> 5) << 2; // 1bpp 行按 4 字节对齐
  const andSize = andRow * h;
  const buf = Buffer.alloc(40 + xorSize + andSize);

  // BITMAPINFOHEADER（40 字节）
  buf.writeUInt32LE(40, 0);
  buf.writeInt32LE(w, 4);
  buf.writeInt32LE(h * 2, 8); // XOR + AND 总高度
  buf.writeUInt16LE(1, 12);   // biPlanes
  buf.writeUInt16LE(32, 14);  // biBitCount
  buf.writeUInt32LE(0, 16);   // BI_RGB
  buf.writeUInt32LE(xorSize + andSize, 20);
  buf.writeInt32LE(0, 24);    // biXPelsPerMeter
  buf.writeInt32LE(0, 28);    // biYPelsPerMeter
  buf.writeUInt32LE(0, 32);   // biClrUsed
  buf.writeUInt32LE(0, 36);   // biClrImportant

  // XOR 位图：自底向上 BGRA（直通 alpha）
  let p = 40;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      buf[p++] = rgba[i + 2]; // B
      buf[p++] = rgba[i + 1]; // G
      buf[p++] = rgba[i];     // R
      buf[p++] = rgba[i + 3]; // A
    }
  }

  // AND mask：自底向上，不透明(≥128) bit=0，透明 bit=1
  const andStart = 40 + xorSize;
  for (let y = h - 1; y >= 0; y--) {
    const rowStart = andStart + (h - 1 - y) * andRow;
    for (let x = 0; x < w; x++) {
      const a = rgba[(y * w + x) * 4 + 3];
      if (a < 128) {
        buf[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return buf;
}

function buildCur(images) {
  const count = images.length;
  const headerSize = 6 + 16 * count;
  const dir = Buffer.alloc(headerSize);
  dir.writeUInt16LE(0, 0);     // reserved
  dir.writeUInt16LE(2, 2);     // type = CUR
  dir.writeUInt16LE(count, 4); // count

  let offset = headerSize;
  const blobs = [];
  for (let i = 0; i < count; i++) {
    const img = images[i];
    const data = buildImageData(img.rgba, img.size, img.size);
    const e = 6 + i * 16;
    dir.writeUInt8(img.size & 0xff, e);
    dir.writeUInt8(img.size & 0xff, e + 1);
    dir.writeUInt8(0, e + 2); // colorCount
    dir.writeUInt8(0, e + 3); // reserved
    dir.writeUInt16LE(img.hotX, e + 4);
    dir.writeUInt16LE(img.hotY, e + 6);
    dir.writeUInt32LE(data.length, e + 8);
    dir.writeUInt32LE(offset, e + 12);
    blobs.push(data);
    offset += data.length;
  }
  return Buffer.concat([dir].concat(blobs));
}

// ---- 光标资产组装（.cur + .svg 参考）----
function buildCursorAssets(kind) {
  const images = [];
  for (const size of SIZES) {
    const rgba = renderRgba(kind, size);
    let hotX = 0;
    let hotY = 0;
    if (kind === 'hand') {
      // 热区由设计几何换算：食指尖端顶点在各档尺寸下的像素坐标（四舍五入到整数像素）
      hotX = Math.round(HAND_SPEC.tip.x * size);
      hotY = Math.round(HAND_SPEC.tip.y * size);
    }
    images.push({ size: size, rgba: rgba, hotX: hotX, hotY: hotY });
  }
  const cur = buildCur(images);
  const svg = buildReferenceSvg(kind);
  return { kind: kind, images: images, cur: cur, svg: svg };
}

// ---- SVG 参考版（同一 SDF 几何：轮廓等值线追踪 → 分层描边/填充，便于核对）----

// Marching Squares：对 SDF 的零等值线/外扩等值线采样并连成闭合路径
// pad：采样域向 [-pad, 1+pad] 外扩，确保贴边几何（箭头箭尖/左翼）的外扩轮廓不被裁切
function traceContour(sdfNorm, iso, pad, N) {
  const coord = (k) => -pad + (k / N) * (1 + 2 * pad);
  const grid = [];
  for (let j = 0; j <= N; j++) {
    const row = new Float64Array(N + 1);
    const v = coord(j);
    for (let i = 0; i <= N; i++) row[i] = sdfNorm(coord(i), v) - iso;
    grid.push(row);
  }
  // 每条带符号的网格边只对应一个交点 key：'h,i,j'（水平边）、'v,i,j'（垂直边）
  const points = new Map();
  const adj = new Map();
  function edgePoint(key, ax, ay, bx, by, va, vb) {
    let p = points.get(key);
    if (!p) {
      const t = clamp01(va / (va - vb));
      p = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
      points.set(key, p);
      adj.set(key, []);
    }
    return key;
  }
  function link(a, b) {
    if (!a || !b || a === b) return;
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const v0 = grid[j][i];
      const v1 = grid[j][i + 1];
      const v2 = grid[j + 1][i + 1];
      const v3 = grid[j + 1][i];
      const c0 = v0 < 0 ? 1 : 0;
      const c1 = v1 < 0 ? 2 : 0;
      const c2 = v2 < 0 ? 4 : 0;
      const c3 = v3 < 0 ? 8 : 0;
      const code = c0 | c1 | c2 | c3;
      if (code === 0 || code === 15) continue;
      const x0 = coord(i);
      const y0 = coord(j);
      const x1 = coord(i + 1);
      const y1 = coord(j + 1);
      const top = () => edgePoint('h,' + i + ',' + j, x0, y0, x1, y0, v0, v1);
      const right = () => edgePoint('v,' + (i + 1) + ',' + j, x1, y0, x1, y1, v1, v2);
      const bottom = () => edgePoint('h,' + i + ',' + (j + 1), x0, y1, x1, y1, v3, v2);
      const left = () => edgePoint('v,' + i + ',' + j, x0, y0, x0, y1, v0, v3);
      const centerInside = sdfNorm((x0 + x1) * 0.5, (y0 + y1) * 0.5) - iso < 0;
      switch (code) {
        case 1: link(top(), left()); break;
        case 2: link(top(), right()); break;
        case 3: link(left(), right()); break;
        case 4: link(right(), bottom()); break;
        case 5:
          if (centerInside) { link(top(), right()); link(bottom(), left()); }
          else { link(top(), left()); link(right(), bottom()); }
          break;
        case 6: link(top(), bottom()); break;
        case 7: link(left(), bottom()); break;
        case 8: link(bottom(), left()); break;
        case 9: link(top(), bottom()); break;
        case 10:
          if (centerInside) { link(top(), left()); link(right(), bottom()); }
          else { link(top(), right()); link(bottom(), left()); }
          break;
        case 11: link(right(), bottom()); break;
        case 12: link(left(), right()); break;
        case 13: link(top(), right()); break;
        case 14: link(top(), left()); break;
        default: break;
      }
    }
  }

  // 沿邻接表串成闭环
  const loops = [];
  const visited = new Set();
  for (const startKey of adj.keys()) {
    if (visited.has(startKey)) continue;
    const loop = [];
    let prev = null;
    let cur = startKey;
    while (cur && !visited.has(cur)) {
      visited.add(cur);
      loop.push(points.get(cur));
      const nb = adj.get(cur);
      let next = null;
      for (let k = 0; k < nb.length; k++) {
        if (nb[k] !== prev && !visited.has(nb[k])) { next = nb[k]; break; }
      }
      prev = cur;
      cur = next;
    }
    if (loop.length < 3) continue;
    // 过滤网格边界上的零面积噪点环
    let area = 0;
    for (let k = 0; k < loop.length; k++) {
      const p = loop[k];
      const q = loop[(k + 1) % loop.length];
      area += p.x * q.y - q.x * p.y;
    }
    if (Math.abs(area) * 0.5 > 2e-5) loops.push(loop);
  }
  return loops;
}

// Ramer-Douglas-Peucker 抽稀（闭合环按首尾最远点切分后抽稀）
function simplifyClosed(loop, eps) {
  if (loop.length <= 6) return loop;
  // 找距首点最远的顶点，拆成两段分别抽稀
  let far = 0;
  let farD = -1;
  for (let i = 1; i < loop.length; i++) {
    const d = Math.hypot(loop[i].x - loop[0].x, loop[i].y - loop[0].y);
    if (d > farD) { farD = d; far = i; }
  }
  function rdp(pts) {
    if (pts.length <= 2) return pts;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-12;
    let maxD = -1;
    let idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / len;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD <= eps) return [a, b];
    const left = rdp(pts.slice(0, idx + 1));
    const right = rdp(pts.slice(idx));
    return left.slice(0, -1).concat(right);
  }
  const segA = loop.slice(0, far + 1);
  const segB = loop.slice(far).concat([loop[0]]);
  return rdp(segA).slice(0, -1).concat(rdp(segB).slice(0, -1));
}

function loopsToPath(loops, scale) {
  const parts = [];
  for (const loop of loops) {
    const pts = simplifyClosed(loop, 0.0032);
    if (pts.length < 3) continue;
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      const x = (pts[i].x * scale).toFixed(2);
      const y = (pts[i].y * scale).toFixed(2);
      d += (i === 0 ? 'M' : 'L') + x + ' ' + y;
    }
    parts.push(d + 'Z');
  }
  return parts.join('');
}

function buildReferenceSvg(kind) {
  const REF = 64; // 参考 SVG 按 64px 档位几何绘制
  const geo = makeGeometry(kind, REF);
  const N = 256;
  const PAD = 0.12;
  const sdfNorm = (u, v) => geo.sdf(u * REF, v * REF);
  const baseLoops = traceContour(sdfNorm, 0, PAD, N);
  const outerLoops = traceContour(sdfNorm, geo.outerW * 0.98, PAD, N);
  const basePath = loopsToPath(baseLoops, REF);
  const outerPath = loopsToPath(outerLoops, REF);

  const hot = kind === 'hand'
    ? { x: HAND_SPEC.tip.x * REF, y: HAND_SPEC.tip.y * REF }
    : { x: 0, y: 0 };

  const gradGold = '<linearGradient id="mj-gold" x1="0" y1="0" x2="0.45" y2="1">' +
    GOLD_STOPS.map((s) =>
      '<stop offset="' + (s[0] * 100).toFixed(0) + '%" stop-color="' + hexCss(s[1]) + '"/>'
    ).join('') +
    '</linearGradient>';

  const gradObs = '<linearGradient id="mj-obsidian" x1="0" y1="0" x2="0.8" y2="1">' +
    '<stop offset="0%" stop-color="' + hexCss(PALETTE.obsidianHi) + '"/>' +
    '<stop offset="48%" stop-color="' + hexCss(PALETTE.obsidianMid) + '"/>' +
    '<stop offset="100%" stop-color="' + hexCss(PALETTE.obsidianLo) + '"/>' +
    '</linearGradient>';

  const gradSheen = '<linearGradient id="mj-sheen" x1="0" y1="0" x2="0.85" y2="0.95">' +
    '<stop offset="0%" stop-color="' + hexCss(PALETTE.champagneLight) + '" stop-opacity="0.6"/>' +
    '<stop offset="40%" stop-color="' + hexCss(PALETTE.champagne) + '" stop-opacity="0.14"/>' +
    '<stop offset="100%" stop-color="' + hexCss(PALETTE.champagne) + '" stop-opacity="0"/>' +
    '</linearGradient>';

  // 手型指缝参考线
  let creaseSvg = '';
  if (kind === 'hand') {
    creaseSvg = '<g fill="none" stroke="' + hexCss(PALETTE.groove) + '" stroke-opacity="0.72" ' +
      'stroke-linecap="round" stroke-width="' + (geo.creaseW * 1.5).toFixed(2) + '">' +
      HAND_SPEC.creases.map((c) =>
        '<path d="M' + (c.ax * REF).toFixed(2) + ' ' + (c.ay * REF).toFixed(2) +
        'L' + (c.bx * REF).toFixed(2) + ' ' + (c.by * REF).toFixed(2) + '"/>'
      ).join('') +
      '</g>';
  }

  const label = kind === 'hand' ? '手型指针（食指尖端为热区）' : '标准箭头指针（箭尖为热区）';
  const rimStroke = (geo.rimW * 2).toFixed(2);
  const hlStroke = (geo.rimW * 2 + 0.026 * REF * 2).toFixed(2);

  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + REF + '" height="' + REF +
    '" viewBox="0 0 ' + REF + ' ' + REF + '">\n' +
    '  <title>秘境星仪 · ' + label + '</title>\n' +
    '  <desc>设计几何参考图：与 gen-cursors.js 的 SDF 光栅化共享同一几何/配色；' +
    '64px 档热区约 (' + hot.x.toFixed(1) + ', ' + hot.y.toFixed(1) + ')。</desc>\n' +
    '  <defs>\n' +
    '    ' + gradGold + '\n' +
    '    ' + gradObs + '\n' +
    '    ' + gradSheen + '\n' +
    '    <clipPath id="mj-shape"><path d="' + basePath + '"/></clipPath>\n' +
    '  </defs>\n' +
    '  <!-- 1. 外缘深色描边（SDF 外扩等值线） -->\n' +
    '  <path d="' + outerPath + '" fill="' + hexCss(PALETTE.outlineHi) + '" fill-rule="evenodd"/>\n' +
    '  <!-- 2. 黑曜石内芯 + 鎏金细描边（描边仅保留内半边） -->\n' +
    '  <path d="' + basePath + '" fill="url(#mj-obsidian)" fill-rule="evenodd"/>\n' +
    '  <g clip-path="url(#mj-shape)">\n' +
    '    <path d="' + basePath + '" fill="none" stroke="url(#mj-gold)" stroke-width="' + rimStroke +
    '" stroke-linejoin="round"/>\n' +
    '    <!-- 3. 受光面内侧香槟金高光 -->\n' +
    '    <path d="' + basePath + '" fill="none" stroke="url(#mj-sheen)" stroke-width="' + hlStroke +
    '" stroke-linejoin="round"/>\n' +
    '  </g>\n' +
    (creaseSvg ? '  <!-- 4. 指缝暗槽 -->\n  ' + creaseSvg + '\n' : '') +
    '</svg>\n';
}

// ---- 自检 / 结构解析 ----
function inspectCur(buf) {
  const issues = [];
  if (!Buffer.isBuffer(buf) || buf.length < 6) {
    return { ok: false, issues: ['文件过短'], entries: [], bytes: buf ? buf.length : 0 };
  }
  const reserved = buf.readUInt16LE(0);
  const type = buf.readUInt16LE(2);
  const count = buf.readUInt16LE(4);
  if (reserved !== 0) issues.push('ICONDIR.reserved != 0');
  if (type !== 2) issues.push('ICONDIR.type != 2 (CUR)');
  if (count < 1) issues.push('ICONDIR.count < 1');
  const entries = [];
  for (let i = 0; i < count; i++) {
    const e = 6 + i * 16;
    if (e + 16 > buf.length) {
      issues.push('目录项越界 #' + i);
      break;
    }
    const width = buf.readUInt8(e) || 256;
    const height = buf.readUInt8(e + 1) || 256;
    const colorCount = buf.readUInt8(e + 2);
    const dirReserved = buf.readUInt8(e + 3);
    const hotX = buf.readUInt16LE(e + 4);
    const hotY = buf.readUInt16LE(e + 6);
    const bytesInRes = buf.readUInt32LE(e + 8);
    const imageOffset = buf.readUInt32LE(e + 12);
    const entry = { width, height, hotX, hotY, bytesInRes, imageOffset };
    if (width !== height) issues.push('#' + i + ' 宽高不一致');
    if (colorCount !== 0) issues.push('#' + i + ' colorCount != 0');
    if (dirReserved !== 0) issues.push('#' + i + ' 目录 reserved != 0');
    if (hotX > width || hotY > height) issues.push('#' + i + ' 热区越界');
    if (imageOffset + bytesInRes > buf.length) {
      issues.push('#' + i + ' 图像数据越界');
    } else {
      const off = imageOffset;
      const biSize = buf.readUInt32LE(off);
      const biWidth = buf.readInt32LE(off + 4);
      const biHeight = buf.readInt32LE(off + 8);
      const biPlanes = buf.readUInt16LE(off + 12);
      const biBitCount = buf.readUInt16LE(off + 14);
      const biCompression = buf.readUInt32LE(off + 16);
      const biSizeImage = buf.readUInt32LE(off + 20);
      const andRow = ((width + 31) >> 5) << 2;
      const expectSizeImage = width * height * 4 + andRow * height;
      if (biSize !== 40) issues.push('#' + i + ' biSize != 40');
      if (biWidth !== width) issues.push('#' + i + ' biWidth 不符');
      if (biHeight !== height * 2) issues.push('#' + i + ' biHeight != 2*h');
      if (biPlanes !== 1) issues.push('#' + i + ' biPlanes != 1');
      if (biBitCount !== 32) issues.push('#' + i + ' biBitCount != 32');
      if (biCompression !== 0) issues.push('#' + i + ' biCompression != 0');
      if (biSizeImage !== expectSizeImage) issues.push('#' + i + ' biSizeImage 不符');
      if (bytesInRes !== 40 + expectSizeImage) issues.push('#' + i + ' bytesInRes 不符');
    }
    entries.push(entry);
  }
  return { ok: issues.length === 0, issues: issues, type: type, count: count, entries: entries, bytes: buf.length };
}

function formatInspect(name, info) {
  const lines = [];
  lines.push(name + ': ' + info.bytes + ' 字节，type=' + info.type + '，图像数=' + info.count);
  for (const e of info.entries) {
    lines.push('  ' + e.width + '×' + e.height + '  hot=(' + e.hotX + ',' + e.hotY + ')  bytes=' +
      e.bytesInRes + '  offset=' + e.imageOffset);
  }
  if (!info.ok) lines.push('  [错误] ' + info.issues.join('; '));
  return lines.join('\n');
}

// ---- 主流程 ----
function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');

  const assets = {
    arrow: buildCursorAssets('arrow'),
    hand: buildCursorAssets('hand')
  };

  const files = [
    { name: 'arrow.cur', data: assets.arrow.cur, kind: 'cur' },
    { name: 'hand.cur', data: assets.hand.cur, kind: 'cur' },
    { name: 'arrow.svg', data: Buffer.from(assets.arrow.svg, 'utf8'), kind: 'svg' },
    { name: 'hand.svg', data: Buffer.from(assets.hand.svg, 'utf8'), kind: 'svg' }
  ];

  if (checkOnly) {
    let ok = true;
    for (const f of files) {
      const p = path.join(OUT_DIR, f.name);
      if (!fs.existsSync(p)) {
        console.log('[check] 缺失: ' + p);
        ok = false;
        continue;
      }
      const disk = fs.readFileSync(p);
      if (!disk.equals(f.data)) {
        console.log('[check] 与最新几何不一致: ' + p);
        ok = false;
      }
    }
    for (const kind of ['arrow', 'hand']) {
      const buf = fs.readFileSync(path.join(OUT_DIR, kind + '.cur'));
      const info = inspectCur(buf);
      console.log(formatInspect('native/cursors/' + kind + '.cur', info));
      if (!info.ok) ok = false;
    }
    console.log(ok ? 'CHECK_OK' : 'CHECK_FAILED');
    process.exitCode = ok ? 0 : 1;
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of files) {
    fs.writeFileSync(path.join(OUT_DIR, f.name), f.data);
  }

  console.log('已生成 native/cursors/（幂等，可重复运行）：');
  let allOk = true;
  for (const kind of ['arrow', 'hand']) {
    const p = path.join(OUT_DIR, kind + '.cur');
    const buf = fs.readFileSync(p);
    const info = inspectCur(buf);
    console.log(formatInspect('native/cursors/' + kind + '.cur', info));
    // 热区断言：箭头严格 (0,0)；手型落在食指尖端附近且不越界
    for (const e of info.entries) {
      if (kind === 'arrow' && (e.hotX !== 0 || e.hotY !== 0)) {
        console.log('  [错误] arrow 热区必须为 (0,0)，实际 (' + e.hotX + ',' + e.hotY + ')');
        allOk = false;
      }
      if (kind === 'hand') {
        const expX = Math.round(HAND_SPEC.tip.x * e.width);
        const expY = Math.round(HAND_SPEC.tip.y * e.height);
        if (e.hotX !== expX || e.hotY !== expY) {
          console.log('  [错误] hand 热区应为 (' + expX + ',' + expY + ')，实际 (' + e.hotX + ',' + e.hotY + ')');
          allOk = false;
        }
      }
    }
    if (!info.ok) allOk = false;
  }
  console.log('参考矢量: native/cursors/arrow.svg (' + assets.arrow.svg.length + ' 字符), hand.svg (' +
    assets.hand.svg.length + ' 字符)');
  console.log(allOk ? 'GEN_OK' : 'GEN_FAILED');
  process.exitCode = allOk ? 0 : 1;
}

main();
