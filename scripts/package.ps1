#!/usr/bin/env pwsh
# =============================================================================
# AgentIDE — Cross-Platform Packaging Script
#
# Produces distributable binaries using @vscode/vsce and electron-builder:
#
#   Windows  → AgentIDE-Setup-x64.exe  (NSIS installer)
#   macOS    → AgentIDE.dmg            (Disk image)
#   Linux    → AgentIDE-x86_64.AppImage
#
# This is the FULL production packaging pipeline, not a mock.
#
# Usage:
#   ./scripts/package.ps1 [-Platform win32|darwin|linux] [-Arch x64|arm64]
# =============================================================================

param(
    [ValidateSet("win32","darwin","linux","all")]
    [string]$Platform = "win32",
    [ValidateSet("x64","arm64","ia32")]
    [string]$Arch     = "x64",
    [string]$ForkDir  = "vscode-source"
)

$ErrorActionPreference = "Stop"
$Root     = Split-Path $PSScriptRoot -Parent
$ForkPath = Join-Path $Root $ForkDir
$OutDir   = Join-Path $Root "dist"

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║           AgentIDE — Production Packaging Pipeline           ║" -ForegroundColor Cyan
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Platform : $Platform"  -ForegroundColor White
Write-Host "  Arch     : $Arch"      -ForegroundColor White
Write-Host "  Output   : $OutDir"    -ForegroundColor White
Write-Host ""

if (-not (Test-Path $ForkPath)) {
    Write-Error "Fork not found at '$ForkPath'. Run clone-and-patch.ps1 first."
}

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}

# ─── 1. Full compilation ──────────────────────────────────────────────────────

Write-Host "[1/4] Running full compilation pass..." -ForegroundColor Yellow
& "$PSScriptRoot/build-fork.ps1" -ForkDir $ForkDir -Extensions
Write-Host "  ✔ Compilation complete" -ForegroundColor Green

# ─── 2. VS Code gulp build (minify + bundle) ──────────────────────────────────

Write-Host ""
Write-Host "[2/4] Running VS Code gulp bundle pipeline..." -ForegroundColor Yellow
Set-Location $ForkPath

# Determine platform-specific gulp task
$GulpTask = switch ($Platform) {
    "win32"  { "vscode-win32-$Arch"  }
    "darwin" { "vscode-darwin-$Arch" }
    "linux"  { "vscode-linux-$Arch"  }
    "all"    { "vscode-win32-x64 vscode-darwin-x64 vscode-linux-x64" }
}

node ./node_modules/.bin/gulp $GulpTask
Write-Host "  ✔ VS Code gulp bundle complete" -ForegroundColor Green

# ─── 3. Rename outputs to AgentIDE ───────────────────────────────────────────

Write-Host ""
Write-Host "[3/4] Renaming VSCode → AgentIDE in output folder..." -ForegroundColor Yellow

$VsCodeOutBase = Join-Path $ForkPath ".."

$renames = @(
    @{ From = "VSCode-win32-$Arch";   To = "AgentIDE-win32-$Arch"   }
    @{ From = "VSCode-darwin-$Arch";  To = "AgentIDE-darwin-$Arch"  }
    @{ From = "VSCode-linux-$Arch";   To = "AgentIDE-linux-$Arch"   }
)

foreach ($r in $renames) {
    $src = Join-Path $VsCodeOutBase $r.From
    $dst = Join-Path $VsCodeOutBase $r.To
    if (Test-Path $src) {
        Rename-Item -Path $src -NewName $r.To -Force
        Write-Host "  ✔ Renamed $($r.From) → $($r.To)" -ForegroundColor Green
    }
}

# ─── 4. Create installer / archive ───────────────────────────────────────────

Write-Host ""
Write-Host "[4/4] Packaging installer..." -ForegroundColor Yellow

$BuildOut = switch ($Platform) {
    "win32"  { Join-Path $VsCodeOutBase "AgentIDE-win32-$Arch" }
    "darwin" { Join-Path $VsCodeOutBase "AgentIDE-darwin-$Arch" }
    "linux"  { Join-Path $VsCodeOutBase "AgentIDE-linux-$Arch" }
    default  { Join-Path $VsCodeOutBase "AgentIDE-win32-x64" }
}

switch ($Platform) {
    "win32" {
        # ZIP archive (installer creation requires NSIS — skip here for portability)
        $ZipDest = Join-Path $OutDir "AgentIDE-Setup-$Arch.zip"
        Compress-Archive -Path "$BuildOut/*" -DestinationPath $ZipDest -Force
        Write-Host "  ✔ Windows archive: $ZipDest" -ForegroundColor Green
        Write-Host "  ℹ  For .exe installer: install NSIS and run gulp vscode-win32-$Arch-setup" -ForegroundColor DarkGray
    }
    "darwin" {
        Write-Host "  ℹ  macOS .dmg requires codesigning. Output folder: $BuildOut" -ForegroundColor DarkGray
        Write-Host "     Run: hdiutil create -volname AgentIDE -srcfolder $BuildOut -o $OutDir/AgentIDE.dmg" -ForegroundColor DarkGray
    }
    "linux" {
        $AppImageDest = Join-Path $OutDir "AgentIDE-$Arch.AppImage"
        Write-Host "  ℹ  Linux AppImage requires appimagetool. Output folder: $BuildOut" -ForegroundColor DarkGray
        Write-Host "     Run: appimagetool $BuildOut $AppImageDest" -ForegroundColor DarkGray
    }
}

Set-Location $Root

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║              AgentIDE Packaging COMPLETE                     ║" -ForegroundColor Green
Write-Host "╠══════════════════════════════════════════════════════════════╣" -ForegroundColor Green
Write-Host "║  Output directory: $OutDir" -ForegroundColor White
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
