'use strict';
// 秘境星仪 安装引导程序（Setup EXE）核验脚本 — 零外部依赖，仅用 Node 内置模块。
//
// 覆盖：
//   1) 内嵌 MSI 与 release MSI 字节级一致（--sha256 + --extract 回读 SHA256/大小）
//   2) 命令行参数边界（--help=0、--extract 缺目录=2、未知参数=2），临时目录清理干净
//   3) 图标：ExtractIconEx 读取 PE 内嵌图标资源，要求纯金色且与 秘境星仪.exe 逐像素一致；
//      SHGetFileInfo（与资源管理器同源）展示图标需金色占主导（同步文件夹可能叠加蓝色角标覆盖层，仅记录像素数）；
//      .msi 仍为系统通用蓝色图标（记录现状，说明为何提供 EXE 引导器）
//   4) 版本信息（ProductName / FileVersion / OriginalFilename / CompanyName）
//   5) 自定义 WinForms 向导依赖：PE 子系统为 Windows GUI（默认双击不弹控制台）、
//      程序集引用含 System.Windows.Forms / System.Drawing、manifest 为 asInvoker 且不声明 dpiAware
//   6) --help 文案：标题含版本号、用法行覆盖 --extract/--sha256/--quiet/--passive/--norestart
//   7) 无残留进程、无残留临时目录
// 版本号与默认产物文件名从 package.json 的 version 读取，避免每次升版硬编码。
// 不运行真正的安装（不调用 msiexec /i），避免改动本机环境。
//
// 用法：node scripts/verify-setup.js [--exe <安装.exe>] [--msi <MSI>] [--app-exe <秘境星仪.exe>]

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = String(PKG.version || '');
if (!/^\d+\.\d+\.\d+$/.test(VERSION)) {
  console.error('package.json version 非法: ' + VERSION);
  process.exit(2);
}
const DEFAULTS = {
  exe: path.join(ROOT, 'release', `秘境星仪-${VERSION}-x64-安装.exe`),
  msi: path.join(ROOT, 'release', `秘境星仪-${VERSION}-x64.msi`),
  appExe: path.join(ROOT, 'dist', '秘境星仪', '秘境星仪.exe'),
};

function parseArgs(argv) {
  const opts = Object.assign({}, DEFAULTS);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--exe' && argv[i + 1]) opts.exe = path.resolve(argv[++i]);
    else if (a === '--msi' && argv[i + 1]) opts.msi = path.resolve(argv[++i]);
    else if (a === '--app-exe' && argv[i + 1]) opts.appExe = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log('用法: node scripts/verify-setup.js [--exe <安装.exe>] [--msi <MSI>] [--app-exe <秘境星仪.exe>]');
      process.exit(0);
    } else {
      console.error('未知参数: ' + a);
      process.exit(2);
    }
  }
  return opts;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function runExe(exe, args) {
  return spawnSync(exe, args, { encoding: 'utf8', timeout: 60000, windowsHide: true });
}

function psQuote(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

// Windows PowerShell 5.1：-EncodedCommand 规避执行策略限制，也避免命令行转义问题
function runPowerShell(script) {
  const enc = Buffer.from(script, 'utf16le').toString('base64');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', enc], {
    encoding: 'utf8',
    timeout: 90000,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
  return r;
}

function probeShellIcons(paths) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Drawing',
    "Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'",
    'using System;',
    'using System.IO;',
    'using System.Runtime.InteropServices;',
    'public static class PeProbe {',
    '  // 读取 PE 可选头 Subsystem（2 = IMAGE_SUBSYSTEM_WINDOWS_GUI，3 = CONSOLE）；失败返回 -1',
    '  public static int GetSubsystem(string path) {',
    '    using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {',
    '      using (BinaryReader br = new BinaryReader(fs)) {',
    '        fs.Seek(0x3C, SeekOrigin.Begin);',
    '        int pe = br.ReadInt32();',
    '        if (pe <= 0 || pe + 96 > fs.Length) return -1;',
    '        fs.Seek(pe, SeekOrigin.Begin);',
    '        if (br.ReadUInt32() != 0x00004550u) return -1;',
    '        fs.Seek(pe + 20, SeekOrigin.Begin);',
    '        int optSize = br.ReadUInt16();',
    '        if (optSize < 70) return -1;',
    '        fs.Seek(pe + 24, SeekOrigin.Begin);',
    '        ushort magic = br.ReadUInt16();',
    '        if (magic != 0x10b && magic != 0x20b) return -1;',
    '        fs.Seek(pe + 24 + 68, SeekOrigin.Begin);',
    '        return br.ReadUInt16();',
    '      }',
    '    }',
    '  }',
    '}',
    'public static class ShellIconProbe {',
    '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
    '  public struct SHFILEINFO {',
    '    public IntPtr hIcon; public int iIcon; public uint dwAttributes;',
    '    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szDisplayName;',
    '    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string szTypeName;',
    '  }',
    '  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
    '  public static extern IntPtr SHGetFileInfo(string pszPath, uint dwFileAttributes, out SHFILEINFO psfi, uint cbFileInfo, uint uFlags);',
    '  [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr hIcon);',
    '  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
    '  public static extern uint ExtractIconEx(string lpszFile, int nIconIndex, IntPtr[] phiconLarge, IntPtr[] phiconSmall, uint nIcons);',
    '  public static System.Drawing.Bitmap GetShell(string path, bool large) {',
    '    SHFILEINFO sfi;',
    '    uint flags = 0x100u | (large ? 0x0u : 0x1u);',
    '    IntPtr r = SHGetFileInfo(path, 0, out sfi, (uint)Marshal.SizeOf(typeof(SHFILEINFO)), flags);',
    '    if (r == IntPtr.Zero || sfi.hIcon == IntPtr.Zero) return null;',
    '    try { using (var ic = System.Drawing.Icon.FromHandle(sfi.hIcon)) { return ic.ToBitmap(); } }',
    '    finally { DestroyIcon(sfi.hIcon); }',
    '  }',
    '  // 直接读取 PE 内嵌图标资源（不带 Shell 覆盖层，如百度网盘同步空间/OneDrive 角标）',
    '  public static System.Drawing.Bitmap GetRaw(string path, bool large) {',
    '    IntPtr[] h = new IntPtr[1];',
    '    uint n = ExtractIconEx(path, 0, large ? h : null, large ? null : h, 1);',
    '    if (n == 0 || h[0] == IntPtr.Zero) return null;',
    '    try { using (var ic = System.Drawing.Icon.FromHandle(h[0])) { return ic.ToBitmap(); } }',
    '    finally { DestroyIcon(h[0]); }',
    '  }',
    '}',
    "'@",
    'function AnalyzeBitmap([System.Drawing.Bitmap]$bmp) {',
    '  $w = $bmp.Width; $h = $bmp.Height; $gold = 0; $blue = 0; $r = 0L; $g = 0L; $b = 0L; $n = 0L; $sb = New-Object System.Text.StringBuilder',
    '  for ($y = 0; $y -lt $h; $y++) {',
    '    for ($x = 0; $x -lt $w; $x++) {',
    '      $c = $bmp.GetPixel($x, $y); [void]$sb.Append($c.ToArgb()).Append(","); $n++',
    '      if ($c.A -gt 128) {',
    '        $r += $c.R; $g += $c.G; $b += $c.B',
    '        if (($c.R - $c.B) -gt 40 -and $c.R -gt 120) { $gold++ }',
    '        if (($c.B - $c.R) -gt 40 -and $c.B -gt 120) { $blue++ }',
    '      }',
    '    }',
    '  }',
    '  $sha = [Security.Cryptography.SHA256]::Create()',
    '  $pixelHash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($sb.ToString()))).Replace("-", "").ToLower()',
    '  return @{ width = $w; height = $h; gold = $gold; blue = $blue; avgR = [math]::Round($r / [math]::Max($n, 1), 1); avgG = [math]::Round($g / [math]::Max($n, 1), 1); avgB = [math]::Round($b / [math]::Max($n, 1), 1); pixelHash = $pixelHash }',
    '}',
    'function Analyze([string]$p, [bool]$large) {',
    '  $bmp = [ShellIconProbe]::GetShell($p, $large)',
    '  if ($null -eq $bmp) { return @{ error = "no shell icon" } }',
    '  try { return AnalyzeBitmap $bmp } finally { $bmp.Dispose() }',
    '}',
    'function AnalyzeRaw([string]$p, [bool]$large) {',
    '  $bmp = [ShellIconProbe]::GetRaw($p, $large)',
    '  if ($null -eq $bmp) { return @{ error = "no embedded icon" } }',
    '  try { return AnalyzeBitmap $bmp } finally { $bmp.Dispose() }',
    '}',
    '$paths = @(' + paths.map(psQuote).join(', ') + ')',
    '$icons = @()',
    'foreach ($p in $paths) {',
    '  $icons += @{ name = (Split-Path -Leaf $p); small = (Analyze $p $false); large = (Analyze $p $true); rawSmall = (AnalyzeRaw $p $false); rawLarge = (AnalyzeRaw $p $true) }',
    '}',
    '$vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($paths[0])',
    '$subsystem = -1',
    'try { $subsystem = [PeProbe]::GetSubsystem($paths[0]) } catch { $subsystem = -1 }',
    '$refs = @()',
    '$refErr = $null',
    'try {',
    '  $asm = [Reflection.Assembly]::ReflectionOnlyLoadFrom($paths[0])',
    '  $refs = @($asm.GetReferencedAssemblies() | ForEach-Object { $_.Name })',
    '} catch { $refErr = $_.Exception.Message }',
    '$result = @{',
    '  icons = $icons',
    '  pe = @{ subsystem = $subsystem; references = $refs; refError = $refErr }',
    '  version = @{ productName = $vi.ProductName; fileDescription = $vi.FileDescription; fileVersion = $vi.FileVersion; productVersion = $vi.ProductVersion; company = $vi.CompanyName; originalFilename = $vi.OriginalFilename }',
    '}',
    '$result | ConvertTo-Json -Depth 6 -Compress',
  ].join('\n');

  const r = runPowerShell(script);
  if (r.status !== 0) {
    return { error: 'PowerShell 探测失败: ' + (r.stderr || r.stdout || '').slice(0, 500) };
  }
  try {
    return JSON.parse(r.stdout.trim());
  } catch (e) {
    return { error: 'PowerShell 输出解析失败: ' + String(r.stdout).slice(0, 500) };
  }
}

// 通过 CIM 查询是否仍有指向该 exe 的进程残留
function findRunningByPath(exePath) {
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$ProgressPreference = 'SilentlyContinue'",
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
    '$target = ' + psQuote(path.resolve(exePath)),
    '$hits = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $target) } | ForEach-Object { $_.ProcessId })',
    'ConvertTo-Json -Compress @($hits)',
  ].join('\n');
  const r = runPowerShell(script);
  try {
    const arr = JSON.parse((r.stdout || '[]').trim());
    return Array.isArray(arr) ? arr : [arr];
  } catch (e) {
    return null;
  }
}

function listSetupTempDirs() {
  try {
    return fs.readdirSync(os.tmpdir()).filter((n) => /^MijingXingyiSetup-/i.test(n));
  } catch (e) {
    return [];
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const checks = {};
  const errors = [];
  const details = {};
  const check = (name, ok, detail) => {
    checks[name] = !!ok;
    if (!ok) errors.push(name + (detail ? ': ' + detail : ''));
  };

  check('exe.exists', fs.existsSync(opts.exe), opts.exe);
  check('msi.exists', fs.existsSync(opts.msi), opts.msi);
  const appExeExists = fs.existsSync(opts.appExe);
  details.appExeExists = appExeExists;
  if (!checks['exe.exists'] || !checks['msi.exists']) {
    console.log(JSON.stringify({ ok: false, checks, errors }, null, 2));
    console.log('SETUP_VERIFY_FAILED');
    process.exit(1);
  }

  const msiSize = fs.statSync(opts.msi).size;
  const msiSha = sha256File(opts.msi);
  const exeSize = fs.statSync(opts.exe).size;
  details.msi = { size: msiSize, sha256: msiSha };
  details.exe = { size: exeSize, sha256: sha256File(opts.exe) };
  check('exe.largerThanMsi', exeSize > msiSize, 'exe ' + exeSize + ' vs msi ' + msiSize);

  // 1) --sha256：内嵌资源与 release MSI 字节级一致
  const rSha = runExe(opts.exe, ['--sha256']);
  details.sha256Cmd = { status: rSha.status, stdout: (rSha.stdout || '').trim(), stderr: (rSha.stderr || '').trim() };
  const shaParts = (rSha.stdout || '').trim().split(/\s+/);
  check('cli.sha256.exit0', rSha.status === 0, 'status=' + rSha.status);
  check('cli.sha256.matchesMsi', shaParts[0] === msiSha && Number(shaParts[1]) === msiSize, 'got ' + shaParts.slice(0, 2).join(' '));

  // 2) --extract：释放内容与 MSI 一致，结束后清理
  const extractDir = path.join(ROOT, '.cache', 'setup-verify-' + Date.now());
  const rExtract = runExe(opts.exe, ['--extract', extractDir]);
  const extractedMsi = path.join(extractDir, path.basename(opts.msi));
  const extractOk = rExtract.status === 0 && fs.existsSync(extractedMsi) &&
    fs.statSync(extractedMsi).size === msiSize && sha256File(extractedMsi) === msiSha;
  details.extract = {
    status: rExtract.status,
    fileExists: fs.existsSync(extractedMsi),
    size: fs.existsSync(extractedMsi) ? fs.statSync(extractedMsi).size : null,
    sha256: fs.existsSync(extractedMsi) ? sha256File(extractedMsi) : null,
  };
  check('cli.extract.matchesMsi', extractOk, JSON.stringify(details.extract));
  fs.rmSync(extractDir, { recursive: true, force: true });
  check('cli.extract.tmpCleaned', !fs.existsSync(extractDir), extractDir);

  // 3) 参数边界与 --help 文案
  const rHelp = runExe(opts.exe, ['--help']);
  const helpOut = rHelp.stdout || '';
  check('cli.help.exit0', rHelp.status === 0 && /--extract/.test(helpOut), 'status=' + rHelp.status);
  check('cli.help.title', helpOut.includes('秘境星仪 安装程序') && helpOut.includes(VERSION),
    'expected 秘境星仪 安装程序 ' + VERSION);
  const helpTokens = ['--extract', '--sha256', '/quiet', '/passive', '/norestart'];
  check('cli.help.usageLines',
    helpTokens.every((t) => helpOut.includes(t)) && helpOut.includes('秘境星仪-' + VERSION + '-x64-安装.exe'),
    'missing: ' + helpTokens.filter((t) => !helpOut.includes(t)).join(','));
  const rBogus = runExe(opts.exe, ['--bogus']);
  check('cli.unknownArg.exit2', rBogus.status === 2 && (rBogus.stderr || '').length > 0, 'status=' + rBogus.status);
  const rNoDir = runExe(opts.exe, ['--extract']);
  check('cli.extractMissingDir.exit2', rNoDir.status === 2, 'status=' + rNoDir.status);

  // 4) Shell 图标 + 版本信息
  const iconPaths = [opts.exe, opts.msi];
  if (appExeExists) iconPaths.push(opts.appExe);
  const probe = probeShellIcons(iconPaths);
  details.shell = probe;
  if (probe.error) {
    check('shell.probe', false, probe.error);
  } else {
    const byName = {};
    for (const ic of probe.icons) byName[ic.name] = ic;
    const setupIcon = byName[path.basename(opts.exe)];
    const msiIcon = byName[path.basename(opts.msi)];
    const appIcon = appExeExists ? byName[path.basename(opts.appExe)] : null;

    // PE 内嵌图标资源（ExtractIconEx，不含 Shell 覆盖层）：必须为纯金色、无蓝色
    const rawSmall = setupIcon && setupIcon.rawSmall;
    const rawLarge = setupIcon && setupIcon.rawLarge;
    check('icon.embedded.gold',
      rawSmall && rawLarge && rawSmall.gold > 0 && rawSmall.blue === 0 && rawLarge.gold > 0 && rawLarge.blue === 0 &&
      rawSmall.avgR > rawSmall.avgB && rawLarge.avgR > rawLarge.avgB,
      JSON.stringify({ rawSmall, rawLarge }));
    if (appIcon) {
      check('icon.embedded.sameAsAppIcon',
        rawSmall && rawLarge &&
        rawSmall.pixelHash === appIcon.rawSmall.pixelHash &&
        rawLarge.pixelHash === appIcon.rawLarge.pixelHash,
        'setup=' + (rawLarge ? rawLarge.pixelHash : 'none') + ' app=' + appIcon.rawLarge.pixelHash);
    } else {
      details.note = '未找到 dist 主程序，跳过与 秘境星仪.exe 的图标逐像素比对';
    }
    // Shell 实际展示的图标（SHGetFileInfo）：金色占主导。同步文件夹（如桌面百度网盘同步空间）
    // 会叠加蓝色角标覆盖层，故此处不要求 blue===0，只记录覆盖像素数。
    const sSmall = setupIcon && setupIcon.small;
    const sLarge = setupIcon && setupIcon.large;
    check('shell.setupIcon.goldDominant',
      sSmall && sLarge && sSmall.gold > 0 && sLarge.gold > 0 && sSmall.avgR > sSmall.avgB && sLarge.avgR > sLarge.avgB,
      JSON.stringify({ small: sSmall, large: sLarge }));
    details.shellOverlayBluePixels = sLarge ? sLarge.blue : null;
    details.shellIconMatchesAppIconIgnoringOverlay = !!(appIcon && sLarge &&
      sLarge.pixelHash === appIcon.large.pixelHash);
    // 记录现状：.msi 文件本身由系统关联决定，仍为通用蓝色图标（不视为失败）
    details.msiShellIconIsGenericBlue = !!(msiIcon && msiIcon.small.blue > 0 && msiIcon.small.gold === 0);

    const v = probe.version || {};
    check('version.productName', v.productName === '秘境星仪', JSON.stringify(v.productName));
    const versionRe = new RegExp('^' + VERSION.replace(/\./g, '\\.') + '\\.\\d+$');
    check('version.fileVersion', versionRe.test(v.fileVersion || ''), JSON.stringify(v.fileVersion));
    check('version.originalFilename', v.originalFilename === path.basename(opts.exe), JSON.stringify(v.originalFilename));
    check('version.company', v.company === '秘境星仪', JSON.stringify(v.company));

    // 自定义 WinForms 向导：PE 子系统须为 Windows GUI（双击不弹控制台），且引用 WinForms/Drawing
    const pe = probe.pe || {};
    check('pe.subsystemWindowsGui', pe.subsystem === 2, 'subsystem=' + pe.subsystem);
    const refs = Array.isArray(pe.references) ? pe.references : [];
    check('assemblies.winForms', refs.includes('System.Windows.Forms'), pe.refError || JSON.stringify(refs));
    check('assemblies.drawing', refs.includes('System.Drawing'), pe.refError || JSON.stringify(refs));

    // 内嵌 manifest：保留 asInvoker，且不再声明 dpiAware（交由系统 DPI 虚拟化整体缩放）
    const exeRaw = fs.readFileSync(opts.exe).toString('latin1');
    check('manifest.asInvoker',
      exeRaw.includes('requestedExecutionLevel') && exeRaw.includes('level="asInvoker"'),
      'manifest 缺少 asInvoker');
    check('manifest.noDpiAware', !/<dpiAware[\s>]/i.test(exeRaw), 'manifest 仍声明 dpiAware');
  }

  // build-setup.ps1 须保留 WinForms/Drawing 引用（缺失会在下次构建时编译失败或运行期丢界面）
  const setupScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build-setup.ps1'), 'utf8');
  check('buildSetup.winFormsRefs',
    /\/r:System\.Windows\.Forms\.dll/.test(setupScript) && /\/r:System\.Drawing\.dll/.test(setupScript),
    'build-setup.ps1 缺少 /r:System.Windows.Forms.dll 或 /r:System.Drawing.dll');

  // 5) 残留检查
  const tmpDirs = listSetupTempDirs();
  details.setupTempDirs = tmpDirs;
  check('cleanup.noTempDirs', tmpDirs.length === 0, tmpDirs.join(', '));
  const running = findRunningByPath(opts.exe);
  details.runningPids = running;
  check('cleanup.noLingeringProcess', running !== null && running.length === 0, JSON.stringify(running));

  const ok = Object.values(checks).every(Boolean);
  console.log(JSON.stringify({ ok, checks, errors, details }, null, 2));
  console.log(ok ? 'SETUP_VERIFY_OK' : 'SETUP_VERIFY_FAILED');
  process.exit(ok ? 0 : 1);
}

main();
