// electron-builder afterPack 钩子：裁剪 Electron 运行时中本应用用不到的语言包以减小安装包体积。
// 仅保留 zh-CN / en-US；许可证文件（LICENSE.electron.txt、LICENSES.chromium.html）按合规要求保留。
'use strict';

const fs = require('fs');
const path = require('path');

const KEEP_LOCALES = new Set(['zh-CN.pak', 'en-US.pak']);

async function afterPack(context) {
  const appOutDir = context.appOutDir;
  const localesDir = path.join(appOutDir, 'locales');
  if (fs.existsSync(localesDir)) {
    for (const name of fs.readdirSync(localesDir)) {
      if (!KEEP_LOCALES.has(name)) {
        fs.rmSync(path.join(localesDir, name), { force: true });
      }
    }
  }
  // dxcompiler.dll（直译器，约 25 MB）仅供 WebGPU/D3D12 使用；本应用基于 WebGL（ANGLE D3D11 + d3dcompiler_47.dll），
  // 移除后可进一步减小安装包，不影响渲染。已实测冒烟测试通过。
  for (const rel of ['dxcompiler.dll', 'dxil.dll']) {
    const p = path.join(appOutDir, rel);
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  }

  const remain = fs.existsSync(localesDir) ? fs.readdirSync(localesDir).length : 0;
  console.log(`  • afterPack: ${path.basename(appOutDir)} locales kept=${remain}`);
}

module.exports = afterPack;
module.exports.default = afterPack;
