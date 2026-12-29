#requires -Version 7.0
<#
.SYNOPSIS
  构建「秘境星仪」2.3.0 x64 MSI 安装包（WiX 3.14 工具链，自包含）。

.DESCRIPTION
  流程：
    1. 默认调用 scripts\build-native.ps1 生成 dist\秘境星仪\（可用 -SourceDir 指定已有目录，或用 -SkipNative 跳过原生构建）
    2. 若 .cache\wix314\bin\candle.exe 不存在，自动下载并校验解压 WiX 3.14.1 binaries
    3. 若 installer\wix\WixUI_zh-CN.wxl / WixUI_en-us.wxl 缺失，自动下载（仓库已提交副本）
    4. heat 收集源目录到 installer\obj\AppFiles.wxs（-ag 编译期生成稳定组件 GUID，XSL 注入快捷方式）
    5. candle + light（-cultures:zh-cn，LZX 高压缩 -dcl:high，cab 内嵌）输出 release\秘境星仪-2.3.0-x64.msi

.PARAMETER SourceDir
  直接指定待打包的应用目录（如桩目录），不会调用 build-native.ps1。相对路径按仓库根解析。

.PARAMETER SkipNative
  跳过 build-native.ps1，直接使用默认的 dist\秘境星仪\。

.EXAMPLE
  pwsh -NoProfile -File scripts\build-msi.ps1
  pwsh -NoProfile -File scripts\build-msi.ps1 -SkipNative
  pwsh -NoProfile -File scripts\build-msi.ps1 -SourceDir .cache\pkgtest\stage
#>
[CmdletBinding()]
param(
    [string]$SourceDir = '',
    [switch]$SkipNative
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

$productVersion = '2.5.0'
$productArch = 'x64'
$wixZipUrl = 'https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip'
$wxlBaseUrl = 'https://raw.githubusercontent.com/wixtoolset/wix3/wix3141rtm/src/ext/UIExtension/wixlib/'

function Write-Step([string]$Message) {
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Invoke-Download([string]$Uri, [string]$OutFile) {
    Write-Host "    下载 $Uri"
    try {
        Invoke-WebRequest -Uri $Uri -OutFile $OutFile -ErrorAction Stop
    }
    catch {
        if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
            & curl.exe -fsSL -o $OutFile $Uri
            if ($LASTEXITCODE -ne 0) { throw "下载失败: $Uri (curl 退出码 $LASTEXITCODE)" }
        }
        else {
            throw "下载失败: $Uri ($($_.Exception.Message))"
        }
    }
    if (-not (Test-Path -LiteralPath $OutFile -PathType Leaf) -or (Get-Item -LiteralPath $OutFile).Length -le 0) {
        throw "下载结果为空: $OutFile"
    }
}

# 将 WiX 压缩包试解到临时目录并检查关键文件；失败会清理临时目录并抛出异常
function Expand-WixArchive([string]$ZipPath, [string]$Destination) {
    if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    try {
        Expand-Archive -LiteralPath $ZipPath -DestinationPath $Destination -Force -ErrorAction Stop
        $hasCandle = Get-ChildItem -LiteralPath $Destination -Recurse -Filter 'candle.exe' -File -ErrorAction SilentlyContinue | Select-Object -First 1
        $hasUtil = Get-ChildItem -LiteralPath $Destination -Recurse -Filter 'WixUtilExtension.dll' -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $hasCandle -or -not $hasUtil) {
            throw '解压结果不完整（缺少 candle.exe 或 WixUtilExtension.dll）'
        }
    }
    catch {
        Remove-Item -LiteralPath $Destination -Recurse -Force -ErrorAction SilentlyContinue
        throw
    }
}

# ---------------------------------------------------------------------------
# 1. 准备源目录
# ---------------------------------------------------------------------------
if ($SourceDir) {
    $src = if ([IO.Path]::IsPathRooted($SourceDir)) { $SourceDir } else { Join-Path $repoRoot $SourceDir }
    Write-Step "使用指定源目录: $src"
}
elseif ($SkipNative) {
    $src = Join-Path $repoRoot 'dist\秘境星仪'
    Write-Step "跳过原生构建，使用已有产物: $src"
}
else {
    $buildNative = Join-Path $repoRoot 'scripts\build-native.ps1'
    if (-not (Test-Path -LiteralPath $buildNative -PathType Leaf)) {
        throw '未找到 scripts\build-native.ps1；请先完成原生构建，或使用 -SourceDir / -SkipNative 指定已有产物目录。'
    }
    Write-Step '调用 scripts\build-native.ps1 生成 dist\秘境星仪'
    $hostExe = (Get-Process -Id $PID).Path
    & $hostExe -NoProfile -File $buildNative
    if ($LASTEXITCODE -ne 0) { throw "scripts\build-native.ps1 执行失败（退出码 $LASTEXITCODE）" }
    $src = Join-Path $repoRoot 'dist\秘境星仪'
}

if (-not (Test-Path -LiteralPath $src -PathType Container)) {
    throw "源目录不存在: $src"
}
$src = (Resolve-Path -LiteralPath $src).ProviderPath

$exePath = Join-Path $src '秘境星仪.exe'
if (-not (Test-Path -LiteralPath $exePath -PathType Leaf)) {
    throw "源目录缺少主程序 秘境星仪.exe: $src"
}
foreach ($dll in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
    if (-not (Test-Path -LiteralPath (Join-Path $src $dll) -PathType Leaf)) {
        Write-Warning "源目录缺少 $dll（桩目录验证可忽略；真实产物必须包含）"
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $src 'app\index.html') -PathType Leaf)) {
    Write-Warning '源目录缺少 app\index.html'
}

# ---------------------------------------------------------------------------
# 2. WiX 3.14 工具链
# ---------------------------------------------------------------------------
$wixRoot = Join-Path $repoRoot '.cache\wix314'
$wixDir = Join-Path $wixRoot 'bin'
$candle = Join-Path $wixDir 'candle.exe'
$light = Join-Path $wixDir 'light.exe'
$heat = Join-Path $wixDir 'heat.exe'
# util:CloseApplication 需要 WixUtilExtension.dll（随 wix314-binaries.zip 一并提供）
$utilExtDll = Join-Path $wixDir 'WixUtilExtension.dll'

if (-not ((Test-Path -LiteralPath $candle) -and (Test-Path -LiteralPath $light) -and (Test-Path -LiteralPath $heat) -and (Test-Path -LiteralPath $utilExtDll))) {
    Write-Step '准备 WiX 3.14.1 工具链（.cache\wix314\bin）'
    $wixZip = Join-Path $wixRoot 'wix314-binaries.zip'
    $wixZipPart = "$wixZip.part"
    $wixStage = Join-Path $wixRoot 'bin.staging'
    New-Item -ItemType Directory -Force -Path $wixRoot | Out-Null

    # 已存在的压缩包先试解到临时目录校验；损坏/不完整则删除重下，避免半截文件到展开时才失败
    $archiveReady = $false
    if (Test-Path -LiteralPath $wixZip -PathType Leaf) {
        try {
            Expand-WixArchive -ZipPath $wixZip -Destination $wixStage
            $archiveReady = $true
        }
        catch {
            Write-Warning "已有 WiX 压缩包校验失败，将重新下载: $($_.Exception.Message)"
            Remove-Item -LiteralPath $wixZip -Force -ErrorAction SilentlyContinue
        }
    }
    if (-not $archiveReady) {
        if (Test-Path -LiteralPath $wixZipPart) { Remove-Item -LiteralPath $wixZipPart -Force }
        Invoke-Download -Uri $wixZipUrl -OutFile $wixZipPart
        try {
            Expand-WixArchive -ZipPath $wixZipPart -Destination $wixStage
        }
        catch {
            Remove-Item -LiteralPath $wixZipPart -Force -ErrorAction SilentlyContinue
            throw "WiX 压缩包下载不完整或损坏: $wixZipUrl ($($_.Exception.Message))"
        }
        # 试解校验通过后才原子替换正式缓存文件
        Move-Item -LiteralPath $wixZipPart -Destination $wixZip -Force
    }

    if (Test-Path -LiteralPath $wixDir) { Remove-Item -LiteralPath $wixDir -Recurse -Force }
    Move-Item -LiteralPath $wixStage -Destination $wixDir
    if (-not (Test-Path -LiteralPath $candle -PathType Leaf)) {
        $found = Get-ChildItem -LiteralPath $wixDir -Recurse -Filter 'candle.exe' -File | Select-Object -First 1
        if (-not $found) { throw "WiX 解压后未找到 candle.exe: $wixDir" }
        $wixDir = $found.DirectoryName
        $candle = Join-Path $wixDir 'candle.exe'
        $light = Join-Path $wixDir 'light.exe'
        $heat = Join-Path $wixDir 'heat.exe'
        $utilExtDll = Join-Path $wixDir 'WixUtilExtension.dll'
    }
    if (-not ((Test-Path -LiteralPath $candle) -and (Test-Path -LiteralPath $light) -and (Test-Path -LiteralPath $heat) -and (Test-Path -LiteralPath $utilExtDll))) {
        throw "WiX 工具链不完整（缺少 WixUtilExtension.dll）: $wixDir"
    }
}

# ---------------------------------------------------------------------------
# 3. WiX UI 本地化文件（仓库已提交；缺失时自动下载）
# ---------------------------------------------------------------------------
$wxlDir = Join-Path $repoRoot 'installer\wix'
$zhWxl = Join-Path $wxlDir 'WixUI_zh-CN.wxl'
$enWxl = Join-Path $wxlDir 'WixUI_en-us.wxl'
New-Item -ItemType Directory -Force -Path $wxlDir | Out-Null
foreach ($wxlName in @('WixUI_zh-CN.wxl', 'WixUI_en-us.wxl')) {
    $wxlPath = Join-Path $wxlDir $wxlName
    if (-not (Test-Path -LiteralPath $wxlPath -PathType Leaf) -or (Get-Item -LiteralPath $wxlPath).Length -le 0) {
        Write-Step "下载 WiX 本地化文件 $wxlName"
        Invoke-Download -Uri ($wxlBaseUrl + $wxlName) -OutFile $wxlPath
    }
}

$iconFile = Join-Path $repoRoot 'assets\icon.ico'
if (-not (Test-Path -LiteralPath $iconFile -PathType Leaf)) {
    throw "缺少应用图标: $iconFile"
}

# ---------------------------------------------------------------------------
# 4. heat 收集文件
# ---------------------------------------------------------------------------
$objDir = Join-Path $repoRoot 'installer\obj'
if (Test-Path -LiteralPath $objDir) { Remove-Item -LiteralPath $objDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $objDir | Out-Null

$productWxs = Join-Path $repoRoot 'installer\Product.wxs'
$transform = Join-Path $repoRoot 'installer\shortcuts.xsl'
$appFilesWxs = Join-Path $objDir 'AppFiles.wxs'
$appFilesWixobj = Join-Path $objDir 'AppFiles.wixobj'
$productWixobj = Join-Path $objDir 'Product.wixobj'

Write-Step 'heat: 收集应用文件到 installer\obj\AppFiles.wxs'
& $heat dir $src -nologo -ag -scom -sreg -sfrag -srd -dr INSTALLDIR -cg AppFiles -var var.SourceDir -t $transform -out $appFilesWxs
if ($LASTEXITCODE -ne 0) { throw "heat 失败（退出码 $LASTEXITCODE）" }

# ---------------------------------------------------------------------------
# 5. candle 编译
# ---------------------------------------------------------------------------
Write-Step 'candle: 编译 Product.wxs'
# -ext WixUtilExtension：util:CloseApplication（关闭运行中的 秘境星仪.exe）
& $candle $productWxs -nologo -arch x64 -ext WixUIExtension -ext WixUtilExtension "-dSourceDir=$src" "-dIconFile=$iconFile" -out $productWixobj
if ($LASTEXITCODE -ne 0) { throw "candle Product.wxs 失败（退出码 $LASTEXITCODE）" }

Write-Step 'candle: 编译 AppFiles.wxs'
& $candle $appFilesWxs -nologo -arch x64 -ext WixUtilExtension "-dSourceDir=$src" -out $appFilesWixobj
if ($LASTEXITCODE -ne 0) { throw "candle AppFiles.wxs 失败（退出码 $LASTEXITCODE）" }

# ---------------------------------------------------------------------------
# 6. light 链接输出 MSI
# ---------------------------------------------------------------------------
$releaseDir = Join-Path $repoRoot 'release'
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$msiPath = Join-Path $releaseDir "秘境星仪-$productVersion-$productArch.msi"
if (Test-Path -LiteralPath $msiPath) { Remove-Item -LiteralPath $msiPath -Force }

Write-Step "light: 链接生成 $msiPath"
# ICE38 / ICE43：本包固定为每用户安装（perUser + limited，无 ALLUSERS），文件组件使用文件作 KeyPath
#              是微软推荐的每用户 MSI 写法；ICE38/ICE43 面向可按 ALLUSERS 切换的 per-machine 布局，故抑制。
# ICE61：AllowSameVersionUpgrades=yes 允许同版本修复/重装（Maximum=当前版本），属预期行为。
# ICE91：目录固定位于用户配置目录（LocalAppData），不随 ALLUSERS 变化，属预期行为。
# -ext WixUtilExtension：链接 util:CloseApplication 及 WixCloseApplications 自定义动作（CloseOldAppEarly
#              内联 JScript 脚本控制在 253 字符内，不超过 CustomAction.Target 列 255 字符上限，避免 ICE03）。
# 输出到纯 ASCII 临时路径后再移动，避免英文区域设置 Windows 上 WiX 3.14 light.exe CreateCabFinish 报 LGHT0001 (0x8007007B)
$msiTempPath = Join-Path $objDir "MijingXingyi-$productVersion-$productArch.msi"
$wixpdbTempPath = Join-Path $objDir "MijingXingyi-$productVersion-$productArch.wixpdb"
$wixpdbPath = Join-Path $releaseDir "秘境星仪-$productVersion-$productArch.wixpdb"
if (Test-Path -LiteralPath $msiTempPath) { Remove-Item -LiteralPath $msiTempPath -Force }
if (Test-Path -LiteralPath $wixpdbTempPath) { Remove-Item -LiteralPath $wixpdbTempPath -Force }

& $light $productWixobj $appFilesWixobj -nologo -ext WixUIExtension -ext WixUtilExtension -loc $zhWxl -loc $enWxl -cultures:zh-cn -dcl:high -sice:ICE38 -sice:ICE43 -sice:ICE61 -sice:ICE91 -out $msiTempPath
if ($LASTEXITCODE -ne 0) { throw "light 失败（退出码 $LASTEXITCODE）" }
Move-Item -LiteralPath $msiTempPath -Destination $msiPath -Force
if (Test-Path -LiteralPath $wixpdbTempPath) { Move-Item -LiteralPath $wixpdbTempPath -Destination $wixpdbPath -Force }

if (-not (Test-Path -LiteralPath $msiPath -PathType Leaf)) { throw "未生成 MSI: $msiPath" }

$item = Get-Item -LiteralPath $msiPath
$hash = (Get-FileHash -LiteralPath $msiPath -Algorithm SHA256).Hash
Write-Host ''
Write-Host "MSI 已生成: $($item.FullName)" -ForegroundColor Green
Write-Host ("大小: {0:N0} 字节 ({1:N2} MB)" -f $item.Length, ($item.Length / 1MB))
Write-Host "SHA256: $hash"
