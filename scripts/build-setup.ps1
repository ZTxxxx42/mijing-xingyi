#requires -Version 7.0
<#
.SYNOPSIS
  构建「秘境星仪」2.3.0 x64 安装引导程序（带金色应用图标的 EXE，内嵌 MSI）。

.DESCRIPTION
  背景：Windows 资源管理器对 .msi 文件固定显示系统通用图标（Msi.Package\DefaultIcon = msiexec.exe,0，
  无 IconHandler），MSI 的 ARPPRODUCTICON 只作用于「应用和功能」与快捷方式，无法改变 .msi 文件本身图标。
  本脚本用 .NET Framework 自带 csc.exe 把 installer\Setup\Program.cs 编译为 WinExe：
    - 内嵌 release 下的 MSI 为托管资源（MijingXingyiSetup.EmbeddedMsi）
    - /win32icon 指定 assets\icon.ico（金色应用图标）
    - 输出 release\秘境星仪-2.3.0-x64-安装.exe
  运行时不下载/安装任何东西；双击后释放内嵌 MSI 到临时目录并调用 msiexec /i，结束后清理临时文件。

.PARAMETER Msi
  要内嵌的 MSI 路径，默认 release\秘境星仪-2.3.0-x64.msi。

.PARAMETER OutFile
  输出 EXE 路径，默认 release\秘境星仪-2.3.0-x64-安装.exe。

.EXAMPLE
  pwsh -NoProfile -File scripts\build-setup.ps1
  pwsh -NoProfile -File scripts\build-setup.ps1 -Msi release\秘境星仪-2.3.0-x64.msi
#>
[CmdletBinding()]
param(
    [string]$Msi = '',
    [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

$productVersion = '2.5.0'
$productArch = 'x64'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sourceFile = Join-Path $repoRoot 'installer\Setup\Program.cs'
$manifestFile = Join-Path $repoRoot 'installer\Setup\setup.manifest'
$iconFile = Join-Path $repoRoot 'assets\icon.ico'
$resourceName = 'MijingXingyiSetup.EmbeddedMsi'

if (-not $Msi) {
    $Msi = Join-Path $repoRoot "release\秘境星仪-$productVersion-$productArch.msi"
}
elseif (-not [IO.Path]::IsPathRooted($Msi)) {
    $Msi = Join-Path $repoRoot $Msi
}

if (-not $OutFile) {
    $OutFile = Join-Path $repoRoot "release\秘境星仪-$productVersion-$productArch-安装.exe"
}
elseif (-not [IO.Path]::IsPathRooted($OutFile)) {
    $OutFile = Join-Path $repoRoot $OutFile
}

Write-Host '==> 秘境星仪 安装引导程序构建 =='

# ---- 前置检查 ----
foreach ($required in @($csc, $sourceFile, $manifestFile, $iconFile, $Msi)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "缺少必需文件：$required"
    }
}

$msiItem = Get-Item -LiteralPath $Msi
if ($msiItem.Length -le 0) { throw "MSI 为空文件：$Msi" }

$outDir = Split-Path -Parent $OutFile
if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
}
# 编译到临时子目录并使用最终文件名：csc 会把输出文件名写入版本信息 OriginalFilename，
# 直接用临时文件名会残留 .setup-staging-xxx.exe
$stagingDir = Join-Path $outDir ('.setup-staging-' + [Guid]::NewGuid().ToString('N'))
$staging = Join-Path $stagingDir (Split-Path -Leaf $OutFile)
New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null

try {
    Write-Host "    内嵌 MSI: $Msi ($($msiItem.Length) 字节)"
    Write-Host "    输出 EXE: $OutFile"
    # csc 要求所有选项位于源文件之前（CS2022）
    & $csc `
        /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 `
        "/win32icon:$iconFile" `
        "/win32manifest:$manifestFile" `
        /r:System.Drawing.dll `
        /r:System.Windows.Forms.dll `
        "/resource:$Msi,$resourceName" `
        "/out:$staging" `
        $sourceFile
    if ($LASTEXITCODE -ne 0) { throw "csc 编译失败（退出码 $LASTEXITCODE）" }
    if (-not (Test-Path -LiteralPath $staging -PathType Leaf)) { throw "csc 未生成输出文件：$staging" }

    if (Test-Path -LiteralPath $OutFile -PathType Leaf) { Remove-Item -LiteralPath $OutFile -Force }
    Move-Item -LiteralPath $staging -Destination $OutFile
}
finally {
    if (Test-Path -LiteralPath $stagingDir) { Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue }
}

$item = Get-Item -LiteralPath $OutFile
$hash = (Get-FileHash -LiteralPath $OutFile -Algorithm SHA256).Hash
$msiHash = (Get-FileHash -LiteralPath $Msi -Algorithm SHA256).Hash
Write-Host ''
Write-Host "安装引导程序已生成: $($item.FullName)" -ForegroundColor Green
Write-Host ("大小: {0:N0} 字节 ({1:N2} MB)" -f $item.Length, ($item.Length / 1MB))
Write-Host "SHA256: $hash"
Write-Host "内嵌 MSI SHA256: $msiHash"
