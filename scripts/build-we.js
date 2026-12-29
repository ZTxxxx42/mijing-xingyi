/**
 * 秘境星仪 — Wallpaper Engine 创意工坊一键打包脚本（零外部依赖）
 *
 * 用法：npm run build:we
 * 产物：dist-we/（可直接通过 Wallpaper Engine「打开壁纸 -> 从文件打开 -> dist-we/index.html」或导入 project.json 使用）
 *
 * 关键适配：
 *   1. 将 app/vendor/three 下的 ES Module 打包为内联 Blob URL importmap，彻底解决 Wallpaper Engine file:// 协议下的 ESM CORS 拦截；
 *   2. 注入 window.__MJ_WE__ = true，禁止隐藏系统光标并自动隐藏原生宿主专属开关与更新区；
 *   3. 生成完整 project.json（开启 supportsaudioprocessing: true，映射全部主题/预设/钟表/音频律动/内置配乐属性）；
 *   4. 复制预览图 preview.png（若 release/smoke-preview-native.png 存在）。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const OUT_DIR = path.join(ROOT, 'dist-we');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function rmDirSync(dir) {
  if (!fs.existsSync(dir)) return;
  fs.rmSync(dir, { recursive: true, force: true });
}

function copyDirSync(src, dst, filter) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (filter && !filter(s, entry)) continue;
    if (entry.isDirectory()) copyDirSync(s, d, filter);
    else fs.copyFileSync(s, d);
  }
}

// 收集 app/vendor/three 下所有 .js 模块，构建兼容 file:// 的 Blob URL importmap
function buildInlineThreeLoader() {
  const threeDir = path.join(APP_DIR, 'vendor', 'three');
  const modules = {};

  function walk(dir, relPrefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.name.endsWith('.js')) {
        const key = rel === 'three.module.js' ? 'three' : `three/${rel}`;
        modules[key] = fs.readFileSync(full, 'utf8');
      }
    }
  }
  walk(threeDir, '');

  // 将每个 addon 内部的相对 import（如 '../postprocessing/Pass.js' 或 'three'）规范化为统一的 specifier key
  const normalized = {};
  for (const [key, code] of Object.entries(modules)) {
    if (key === 'three') {
      normalized[key] = code;
      continue;
    }
    const baseDir = path.posix.dirname(key);
    const rewritten = code.replace(
      /(from\s+['"]|import\s*\(\s*['"]|import\s+['"])(\.\.?\/[^'"]+\.js)(['"])/g,
      (_, pre, relPath, post) => {
        const resolved = path.posix.normalize(path.posix.join(baseDir, relPath));
        return `${pre}${resolved}${post}`;
      }
    );
    normalized[key] = rewritten;
  }

  return (
    '/* 秘境星仪 Wallpaper Engine file:// 离线 ESM 加载器（自动生成，勿手动编辑） */\n' +
    '(function(){\n' +
    '  window.__MJ_WE__ = true;\n' +
    '  var M = ' + JSON.stringify(normalized) + ';\n' +
    '  var imports = {};\n' +
    '  Object.keys(M).forEach(function(k){\n' +
    '    var blob = new Blob([M[k]], { type: "text/javascript" });\n' +
    '    imports[k] = URL.createObjectURL(blob);\n' +
    '  });\n' +
    '  var s = document.createElement("script");\n' +
    '  s.type = "importmap";\n' +
    '  s.textContent = JSON.stringify({ imports: imports });\n' +
    '  document.head.appendChild(s);\n' +
    '})();\n'
  );
}

function buildProjectJson() {
  return {
    title: '秘境星仪 · 3D 机械钟表天文动态壁纸',
    description:
      '基于 Three.js 的黑曜鎏金 3D 机械天文钟表动态壁纸：实时系统三针、啮合陀飞轮齿轮、4 套高阶主题、屏幕边缘深黯星空渐变、Wallpaper Engine 实时音频律动与内置零依赖 Web Audio 氛围配乐。',
    file: 'index.html',
    type: 'web',
    version: PKG.version,
    preview: 'preview.png',
    general: {
      supportsaudioprocessing: true,
      properties: {
        theme: {
          order: 1,
          text: '秘境主题配色',
          type: 'combo',
          value: 'obsidianGold',
          options: [
            { label: '黑曜鎏金', value: 'obsidianGold' },
            { label: '苍穹秘银', value: 'celestialSilver' },
            { label: '秘境翡翠', value: 'arcaneEmerald' },
            { label: '虚空紫晶', value: 'voidAmethyst' }
          ]
        },
        vibepreset: {
          order: 2,
          text: '一键氛围预设',
          type: 'combo',
          value: 'custom',
          options: [
            { label: '自定义参数', value: 'custom' },
            { label: '静谧深空', value: 'serene' },
            { label: '圣物觉醒', value: 'awakened' },
            { label: '极简低扰', value: 'minimal' }
          ]
        },
        ringcount: {
          order: 3,
          text: '机械星环数量',
          type: 'slider',
          min: 3,
          max: 8,
          value: 6,
          editable: true
        },
        speed: {
          order: 4,
          text: '运转速度 (%)',
          type: 'slider',
          min: 0,
          max: 250,
          value: 100,
          editable: true
        },
        bloom: {
          order: 5,
          text: '辉光强度 (%)',
          type: 'slider',
          min: 0,
          max: 120,
          value: 40,
          editable: true
        },
        bgdensity: {
          order: 6,
          text: '星云与星尘浓度 (%)',
          type: 'slider',
          min: 20,
          max: 180,
          value: 100,
          editable: true
        },
        arcane: {
          order: 7,
          text: '神秘能量强度 (%)',
          type: 'slider',
          min: 20,
          max: 180,
          value: 100,
          editable: true
        },
        audioreactive: {
          order: 8,
          text: '音频律动联动（齿轮/能量响应音乐）',
          type: 'bool',
          value: true
        },
        audiosensitivity: {
          order: 9,
          text: '音频律动灵敏度 (%)',
          type: 'slider',
          min: 20,
          max: 220,
          value: 100,
          editable: true
        },
        bgmenabled: {
          order: 10,
          text: '内置氛围配乐（零依赖合成）',
          type: 'bool',
          value: false
        },
        bgmvolume: {
          order: 11,
          text: '内置配乐音量 (%)',
          type: 'slider',
          min: 0,
          max: 100,
          value: 36,
          editable: true
        },
        clocktick: {
          order: 12,
          text: '机械钟表擒纵滴答声',
          type: 'bool',
          value: true
        },
        showconsole: {
          order: 13,
          text: '显示右下角悬浮控制台按钮',
          type: 'bool',
          value: false
        }
      }
    }
  };
}

function main() {
  rmDirSync(OUT_DIR);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 复制前端资源（排除 vendor/three，因为会内联为 Blob 加载器）
  copyDirSync(APP_DIR, OUT_DIR, (fullPath) => {
    const rel = path.relative(APP_DIR, fullPath).replace(/\\/g, '/');
    return !rel.startsWith('vendor/three') && rel !== 'index.html';
  });

  // 写入 file:// 兼容加载器
  const loaderCode = buildInlineThreeLoader();
  fs.writeFileSync(path.join(OUT_DIR, 'we-three-loader.js'), loaderCode, 'utf8');

  // 生成适配后的 index.html（替换原 importmap 为 we-three-loader.js，并将主脚本转为动态 Blob 模块以规避 file:// 限制）
  let html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  html = html.replace(
    /<script type="importmap">[\s\S]*?<\/script>/,
    '<script src="./we-three-loader.js"></script>'
  );
  // 同步把内联 <script type="module"> 包装成由 we-three-loader 之后的动态 module 加载（保证 importmap 先生效）
  html = html.replace(
    /<script type="module">([\s\S]*?)<\/script>/,
    (_, modBody) =>
      '<script id="mj-main-module" type="text/plain">\n' +
      modBody +
      '\n</script>\n' +
      '<script>(function(){var el=document.getElementById("mj-main-module");var b=new Blob([el.textContent],{type:"text/javascript"});var s=document.createElement("script");s.type="module";s.src=URL.createObjectURL(b);document.body.appendChild(s);})();</script>'
  );
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html, 'utf8');

  // 写入 project.json
  fs.writeFileSync(
    path.join(OUT_DIR, 'project.json'),
    JSON.stringify(buildProjectJson(), null, 2) + '\n',
    'utf8'
  );

  // 复制预览图（若有）
  const previewSrc = path.join(ROOT, 'release', 'smoke-preview-native.png');
  if (fs.existsSync(previewSrc)) {
    fs.copyFileSync(previewSrc, path.join(OUT_DIR, 'preview.png'));
  }

  let totalBytes = 0;
  let fileCount = 0;
  function statDir(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) statDir(p);
      else {
        totalBytes += fs.statSync(p).size;
        fileCount++;
      }
    }
  }
  statDir(OUT_DIR);
  console.log(
    `WE_BUILD_OK dir=${OUT_DIR} files=${fileCount} size=${(totalBytes / 1024 / 1024).toFixed(2)}MB`
  );
}

main();
