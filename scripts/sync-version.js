#!/usr/bin/env node
'use strict';

/**
 * 秘境星仪 — 版本号单一数据源（SSOT）同步与校验脚本
 * 以 package.json 中的 version（纯三段 semver，如 2.3.0）为准，
 * 同步或检查原生宿主、清单、WiX MSI、构建脚本与安装引导程序中的版本号。
 *
 * 用法：
 *   node scripts/sync-version.js          # 按 package.json 同步所有文件
 *   node scripts/sync-version.js --check  # 仅检查一致性（CI 使用，不一致退出码 1）
 *   node scripts/sync-version.js --set 2.4.0  # 更新 package.json 并同步所有文件
 */
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const PKG_PATH = path.join(REPO_ROOT, 'package.json');
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

function parseArgs(argv) {
  const opts = { check: false, setVersion: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--check') opts.check = true;
    else if (argv[i] === '--set' && argv[i + 1]) {
      opts.setVersion = argv[++i].replace(/^v/i, '');
    }
  }
  return opts;
}

function readPackageVersion() {
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
  const ver = String(pkg.version || '').trim();
  if (!SEMVER_RE.test(ver)) {
    throw new Error(`package.json version "${ver}" 不是合法三段 semver (X.Y.Z)`);
  }
  return ver;
}

function buildTargets(ver) {
  const ver4 = `${ver}.0`;
  return [
    {
      file: 'native/Program.cs',
      rules: [
        { re: /(internal\s+const\s+string\s+APP_VERSION\s*=\s*")(\d+\.\d+\.\d+)(")/, rep: `$1${ver}$3` }
      ]
    },
    {
      file: 'native/app.manifest',
      rules: [
        { re: /(<assemblyIdentity\s+version=")(\d+\.\d+\.\d+\.\d+)(")/, rep: `$1${ver4}$3` }
      ]
    },
    {
      file: 'installer/Product.wxs',
      rules: [
        { re: /(Version=")(\d+\.\d+\.\d+)(")/, rep: `$1${ver}$3` },
        { re: /(Description="秘境星仪\s+)(\d+\.\d+\.\d+)(\s+安装程序")/, rep: `$1${ver}$3` }
      ]
    },
    {
      file: 'scripts/build-msi.ps1',
      rules: [
        { re: /(\$productVersion\s*=\s*')(\d+\.\d+\.\d+)(')/, rep: `$1${ver}$3` }
      ]
    },
    {
      file: 'scripts/build-setup.ps1',
      rules: [
        { re: /(\$productVersion\s*=\s*')(\d+\.\d+\.\d+)(')/, rep: `$1${ver}$3` }
      ]
    },
    {
      file: 'installer/Setup/Program.cs',
      rules: [
        { re: /(\[assembly:\s*AssemblyDescription\("秘境星仪\s+)(\d+\.\d+\.\d+)(\s+安装引导程序)/, rep: `$1${ver}$3` },
        { re: /(\[assembly:\s*AssemblyVersion\(")(\d+\.\d+\.\d+\.\d+)("\)\])/, rep: `$1${ver4}$3` },
        { re: /(\[assembly:\s*AssemblyFileVersion\(")(\d+\.\d+\.\d+\.\d+)("\)\])/, rep: `$1${ver4}$3` },
        { re: /(g\.DrawString\("v)(\d+\.\d+\.\d+)(\s+·\s+x64")/, rep: `$1${ver}$3` },
        { re: /(private\s+const\s+string\s+MsiFileName\s*=\s*"秘境星仪-)(\d+\.\d+\.\d+)(-x64\.msi";)/, rep: `$1${ver}$3` },
        { re: /(private\s+const\s+string\s+TempMsiFileName\s*=\s*"MijingXingyi-)(\d+\.\d+\.\d+)(-x64\.msi";)/, rep: `$1${ver}$3` },
        { re: /(Console\.WriteLine\(AppTitle\s*\+\s*"\s+)(\d+\.\d+\.\d+)("\);)/, rep: `$1${ver}$3` },
        { re: /(秘境星仪-)(\d+\.\d+\.\d+)(-x64-安装\.exe)/g, rep: `$1${ver}$3` }
      ]
    },
    {
      file: 'installer/Setup/setup.manifest',
      rules: [
        { re: /(<assemblyIdentity\s+version=")(\d+\.\d+\.\d+\.\d+)(")/, rep: `$1${ver4}$3` }
      ]
    }
  ];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let ver = readPackageVersion();

  if (opts.setVersion) {
    if (!SEMVER_RE.test(opts.setVersion)) {
      console.error(`错误：版本号 "${opts.setVersion}" 必须是纯三段 semver (X.Y.Z)`);
      process.exit(2);
    }
    if (!opts.check && opts.setVersion !== ver) {
      const pkgText = fs.readFileSync(PKG_PATH, 'utf8');
      const nextPkg = pkgText.replace(/("version"\s*:\s*")\d+\.\d+\.\d+(")/, `$1${opts.setVersion}$2`);
      fs.writeFileSync(PKG_PATH, nextPkg, 'utf8');
      console.log(`[updated] package.json -> ${opts.setVersion}`);
    }
    ver = opts.setVersion;
  }

  const targets = buildTargets(ver);
  let drifted = 0;
  let updated = 0;

  for (const t of targets) {
    const abs = path.join(REPO_ROOT, t.file);
    const orig = fs.readFileSync(abs, 'utf8');
    let next = orig;
    for (const r of t.rules) {
      if (!r.re.test(next)) {
        console.error(`[error] ${t.file}: 未匹配规则 ${r.re}`);
        process.exit(1);
      }
      next = next.replace(r.re, r.rep);
    }
    if (next !== orig) {
      drifted++;
      if (opts.check) {
        console.error(`[drift] ${t.file} 版本号与 package.json (${ver}) 不一致`);
      } else {
        fs.writeFileSync(abs, next, 'utf8');
        updated++;
        console.log(`[updated] ${t.file} -> ${ver}`);
      }
    }
  }

  if (opts.check) {
    if (drifted > 0) {
      console.error(`VERSION_CHECK_FAILED: ${drifted} 个文件版本号不一致，请运行 npm run sync-version`);
      process.exit(1);
    }
    console.log(`VERSION_CHECK_OK (${ver}, ${targets.length} files synced)`);
    return;
  }

  console.log(`VERSION_SYNC_OK (${ver}, updated=${updated}/${targets.length})`);
}

main();
