#!/usr/bin/env pwsh

param(
    [string]$ForkDir = "vscode-source",
    [string]$WorkspaceDir = ".",
    [switch]$NoDaemon = $false
)

$ErrorActionPreference = "Stop"
if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {
    $PSNativeCommandUseErrorActionPreference = $false
}

$Root = Split-Path $PSScriptRoot -Parent
$ForkPath = Join-Path $Root $ForkDir
$UserDataDir = Join-Path $Root ".agentide-dev-data"
$daemonJob = $null

Write-Host ""
Write-Host "AgentIDE - development launcher" -ForegroundColor Magenta
Write-Host ""

if (-not (Test-Path $ForkPath)) {
    Write-Error "Fork not found at '$ForkPath'. Run clone-and-patch.ps1 first."
}

try {
    if (-not $NoDaemon) {
        Write-Host "[1/2] Starting AgentIDE daemon on port 49000..." -ForegroundColor Yellow
        $DaemonScript = Join-Path $Root "packages/agent-core/src/daemon.js"

        if (-not (Test-Path $DaemonScript)) {
            Write-Warning "Daemon JS not found. Running 'npx tsc' first..."
            Set-Location $Root
            npx tsc --project tsconfig.json
            if ($LASTEXITCODE -ne 0) {
                throw "AgentIDE package compile failed with exit code $LASTEXITCODE."
            }
        }

        $daemonJob = Start-Job -ScriptBlock {
            param($script, $workspace)
            node $script $workspace
        } -ArgumentList $DaemonScript, $Root

        Write-Host "  Daemon started as job $($daemonJob.Id)" -ForegroundColor Green
        Start-Sleep -Milliseconds 800
    } else {
        Write-Host "[1/2] Daemon skipped" -ForegroundColor DarkGray
    }

    Write-Host ""
    Write-Host "[2/2] Launching AgentIDE desktop dev build..." -ForegroundColor Yellow
    Write-Host "      Workspace: $WorkspaceDir" -ForegroundColor DarkGray

    Set-Location $ForkPath
    $env:VSCODE_DEV = "1"
    $env:AGENTIDE_WS = $Root
    $env:AGENTIDE_DAEMON = "localhost:49000"

    $CodeScript = Join-Path $ForkPath "scripts/code.bat"
    $WorkspacePath = if ([System.IO.Path]::IsPathRooted($WorkspaceDir)) {
        $WorkspaceDir
    } else {
        Join-Path $Root $WorkspaceDir
    }

    if (Test-Path $CodeScript) {
        & $CodeScript "--user-data-dir=$UserDataDir" $WorkspacePath
    } else {
        $ElectronBin = Join-Path $ForkPath "node_modules/.bin/electron.cmd"
        if (-not (Test-Path $ElectronBin)) {
            Write-Error "Could not find scripts/code.bat or Electron in '$ForkPath'."
        }
        & $ElectronBin . "--user-data-dir=$UserDataDir" $WorkspacePath
    }

    if ($LASTEXITCODE -ne 0) {
        throw "AgentIDE dev launch exited with code $LASTEXITCODE."
    }
} finally {
    if ($daemonJob) {
        Write-Host ""
        Write-Host "Stopping AgentIDE daemon job..." -ForegroundColor DarkGray
        Stop-Job $daemonJob -ErrorAction SilentlyContinue
        Remove-Job $daemonJob -ErrorAction SilentlyContinue
    }

    Set-Location $Root
}
