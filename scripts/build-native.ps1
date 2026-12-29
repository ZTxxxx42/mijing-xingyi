#Requires -Version 5.1
<#
  秘境星仪 2.2.0 — 原生宿主构建脚本
  产物：dist\秘境星仪\（秘境星仪.exe + Microsoft.Web.WebView2.Core.dll + Microsoft.Web.WebView2.WinForms.dll
        + WebView2Loader.dll + app\）
  用法：powershell -ExecutionPolicy Bypass -File scripts\build-native.ps1
#>
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

$sdkVersion = '1.0.4443.33'
$sdkUrl = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdkVersion/microsoft.web.webview2.$sdkVersion.nupkg"
$cacheDir = Join-Path $repoRoot '.cache\webview2'
$pkgDir = Join-Path $cacheDir 'pkg'
$coreDll = Join-Path $pkgDir 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$winFormsDll = Join-Path $pkgDir 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$loaderDll = Join-Path $pkgDir 'runtimes\win-x64\native\WebView2Loader.dll'

$nativeDir = Join-Path $repoRoot 'native'
$preloadJs = Join-Path $nativeDir 'web\preload.js'
$manifest = Join-Path $nativeDir 'app.manifest'
$cursorArrow = Join-Path $nativeDir 'cursors\arrow.cur'
$cursorHand = Join-Path $nativeDir 'cursors\hand.cur'
$icon = Join-Path $repoRoot 'assets\icon.ico'
$favicon = Join-Path $repoRoot 'assets\favicon.ico'
$appSrc = Join-Path $repoRoot 'app'
$distDir = Join-Path $repoRoot 'dist\秘境星仪'
$exePath = Join-Path $distDir '秘境星仪.exe'

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

Write-Host '==> 秘境星仪 原生宿主构建 =='

# ---- 前置检查 ----
if (-not (Test-Path -LiteralPath $csc)) { throw "未找到 csc.exe：$csc" }
if (-not (Test-Path -LiteralPath $preloadJs)) { throw "缺少预加载脚本：$preloadJs" }
if (-not (Test-Path -LiteralPath $manifest)) { throw "缺少清单文件：$manifest" }
if (-not (Test-Path -LiteralPath $cursorArrow)) { throw "缺少光标资源：$cursorArrow（需先生成 native\cursors\arrow.cur）" }
if (-not (Test-Path -LiteralPath $cursorHand)) { throw "缺少光标资源：$cursorHand（需先生成 native\cursors\hand.cur）" }
if (-not (Test-Path -LiteralPath $icon)) { throw "缺少图标：$icon" }
if (-not (Test-Path -LiteralPath $appSrc)) { throw "缺少前端目录：$appSrc" }
$running = @(Get-Process -Name '秘境星仪' -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
    $pids = ($running | ForEach-Object { $_.Id }) -join ', '
    throw "检测到 秘境星仪 正在运行（PID: $pids），请先从托盘退出后再构建（否则 dist 下的 DLL/EXE 被占用无法覆盖）。"
}

# ---- 1. 准备 WebView2 SDK ----
if (-not (Test-Path -LiteralPath $coreDll) -or -not (Test-Path -LiteralPath $winFormsDll) -or -not (Test-Path -LiteralPath $loaderDll)) {
    $tmpPkg = Join-Path $repoRoot '.tmp-wv2\pkg'
    $tmpCore = Join-Path $tmpPkg 'lib\net462\Microsoft.Web.WebView2.Core.dll'
    if (Test-Path -LiteralPath $tmpCore) {
        Write-Host "==> 复用本地已解压 SDK：$tmpPkg"
        if (Test-Path -LiteralPath $pkgDir) { Remove-Item -LiteralPath $pkgDir -Recurse -Force }
        New-Item -ItemType Directory -Path $pkgDir -Force | Out-Null
        Copy-Item -LiteralPath $tmpPkg -Destination $pkgDir -Recurse -Force
        # Copy-Item 目标已存在时会把源目录放进目标里一层，修正
        $nested = Join-Path $pkgDir 'pkg'
        if (Test-Path -LiteralPath $nested) {
            Get-ChildItem -LiteralPath $nested -Force | Move-Item -Destination $pkgDir -Force
            Remove-Item -LiteralPath $nested -Recurse -Force
        }
    }
    else {
        Write-Host "==> 下载 WebView2 SDK $sdkVersion"
        if (-not (Test-Path -LiteralPath $cacheDir)) { New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null }
        $nupkg = Join-Path $cacheDir 'pkg.nupkg'
        $zip = Join-Path $cacheDir 'pkg.zip'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $sdkUrl -OutFile $nupkg -UseBasicParsing
        Copy-Item -LiteralPath $nupkg -Destination $zip -Force
        if (Test-Path -LiteralPath $pkgDir) { Remove-Item -LiteralPath $pkgDir -Recurse -Force }
        Expand-Archive -LiteralPath $zip -DestinationPath $pkgDir -Force
    }
}
if (-not (Test-Path -LiteralPath $coreDll)) { throw "SDK 缺少 Microsoft.Web.WebView2.Core.dll：$coreDll" }
if (-not (Test-Path -LiteralPath $winFormsDll)) { throw "SDK 缺少 Microsoft.Web.WebView2.WinForms.dll：$winFormsDll" }
if (-not (Test-Path -LiteralPath $loaderDll)) { throw "SDK 缺少 WebView2Loader.dll：$loaderDll" }

# ---- 2. 准备输出目录 ----
# 整目录清空重建，避免旧 SDK DLL / 孤儿文件残留在 dist 根下被打包进安装包
if (Test-Path -LiteralPath $distDir) { Remove-Item -LiteralPath $distDir -Recurse -Force }
New-Item -ItemType Directory -Path $distDir -Force | Out-Null
$distApp = Join-Path $distDir 'app'
New-Item -ItemType Directory -Path $distApp -Force | Out-Null
Copy-Item -Path (Join-Path $appSrc '*') -Destination $distApp -Recurse -Force
# 虚拟主机下浏览器会自动请求 /favicon.ico；优先用轻量 favicon.ico（16/24/32/48 四档），缺失时回退完整 icon.ico
$faviconSrc = if (Test-Path -LiteralPath $favicon) { $favicon } else { $icon }
Copy-Item -LiteralPath $faviconSrc -Destination (Join-Path $distApp 'favicon.ico') -Force
Copy-Item -LiteralPath $coreDll -Destination (Join-Path $distDir 'Microsoft.Web.WebView2.Core.dll') -Force
Copy-Item -LiteralPath $winFormsDll -Destination (Join-Path $distDir 'Microsoft.Web.WebView2.WinForms.dll') -Force
Copy-Item -LiteralPath $loaderDll -Destination (Join-Path $distDir 'WebView2Loader.dll') -Force

# ---- 3. 编译 ----
$sources = @(Get-ChildItem -LiteralPath $nativeDir -Filter '*.cs' | Sort-Object Name | ForEach-Object { $_.FullName })
if ($sources.Count -eq 0) { throw "native 目录下没有 .cs 源文件：$nativeDir" }

$cscArgs = @(
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    '/codepage:65001',
    '/utf8output',
    "/win32icon:$icon",
    "/win32manifest:$manifest",
    "/resource:$icon,mijing.icon.ico",
    "/resource:$preloadJs,xg.preload.js",
    "/resource:$cursorArrow,mijing.cursor.arrow.cur",
    "/resource:$cursorHand,mijing.cursor.hand.cur",
    '/r:System.dll',
    '/r:System.Core.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Web.Extensions.dll',
    "/r:$coreDll",
    "/r:$winFormsDll",
    "/out:$exePath"
) + $sources

Write-Host "==> 编译 $($sources.Count) 个源文件 -> $exePath"
& $csc @cscArgs
if ($LASTEXITCODE -ne 0) { throw "csc 编译失败（退出码 $LASTEXITCODE）" }
if (-not (Test-Path -LiteralPath $exePath)) { throw "编译完成但未生成 exe：$exePath" }

# ---- 4. 输出大小 ----
Write-Host ''
Write-Host '产物清单：'
$files = @(Get-ChildItem -LiteralPath $distDir -File -Recurse | Sort-Object FullName)
$total = 0L
foreach ($f in $files) {
    $rel = $f.FullName.Substring($distDir.Length + 1)
    $total += $f.Length
    Write-Host ("  {0,12:N0}  {1}" -f $f.Length, $rel)
}
Write-Host ("  文件数：{0}" -f $files.Count)
Write-Host ("  合计：{0:N0} 字节 ({1:N2} MB)" -f $total, ($total / 1MB))
Write-Host 'BUILD_OK'
