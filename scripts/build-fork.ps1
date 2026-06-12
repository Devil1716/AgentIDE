#!/usr/bin/env pwsh

param(
    [switch]$Watch = $false,
    [switch]$Extensions = $false,
    [string]$ForkDir = "vscode-source"
)

$ErrorActionPreference = "Stop"
if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {
    $PSNativeCommandUseErrorActionPreference = $false
}
$Root = Split-Path $PSScriptRoot -Parent
$ForkPath = Join-Path $Root $ForkDir

Write-Host ""
Write-Host "AgentIDE - VS Code fork compiler" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path $ForkPath)) {
    Write-Error "Fork not found at '$ForkPath'. Run clone-and-patch.ps1 first."
}

Write-Host "[1/2] Compiling AgentIDE packages..." -ForegroundColor Yellow
Set-Location $Root
npx tsc --project tsconfig.json
Write-Host "  AgentIDE packages compiled" -ForegroundColor Green

Write-Host ""
Write-Host "[2/2] Compiling VS Code fork..." -ForegroundColor Yellow
Set-Location $ForkPath

if ($Watch) {
    Write-Host "  Running in watch mode. Press Ctrl+C to stop." -ForegroundColor DarkGray
    cmd /c yarn.cmd watch-client
} else {
    $CompileLog = Join-Path $Root "build-fork.log"
    cmd /c "yarn.cmd compile 2>&1" | Tee-Object -FilePath $CompileLog
}
if ($LASTEXITCODE -ne 0) {
    throw "VS Code fork compile failed with exit code $LASTEXITCODE."
}
if (-not $Watch -and (Select-String -Path (Join-Path $Root "build-fork.log") -Pattern "with [1-9][0-9]* errors" -Quiet)) {
    throw "VS Code fork compile reported TypeScript errors. See build-fork.log."
}

Write-Host "  VS Code fork compiled" -ForegroundColor Green

if ($Extensions) {
    Write-Host ""
    Write-Host "  Compiling built-in extensions..." -ForegroundColor Yellow
    cmd /c yarn.cmd gulp compile-extensions-build
    if ($LASTEXITCODE -ne 0) {
        throw "Built-in extension compile failed with exit code $LASTEXITCODE."
    }
    Write-Host "  Extensions compiled" -ForegroundColor Green
}

Set-Location $Root

Write-Host ""
Write-Host "Build complete. Run ./scripts/run-dev.ps1 to launch." -ForegroundColor Green
