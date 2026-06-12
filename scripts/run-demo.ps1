#!/usr/bin/env pwsh
# =============================================================================
# AgentIDE — Quick-Start Demo Runner
#
# This script runs the AgentIDE agent stack WITHOUT cloning VS Code first.
# It lets you validate the agent-core + LLM + execution engine works before
# going through the full Electron build.
#
# It starts:
#   1. AgentIDE Daemon (agent-core/src/daemon.js)
#   2. Interactive CLI client (scripts/client.js)
#
# Usage:
#   ./scripts/run-demo.ps1
# =============================================================================

$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Magenta
Write-Host "║          AgentIDE — Standalone Demo Runner                   ║" -ForegroundColor Magenta
Write-Host "║    (Agent loop without Electron — tests core systems)         ║" -ForegroundColor Magenta
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Magenta
Write-Host ""

Set-Location $Root

# ─── 1. Compile packages if needed ───────────────────────────────────────────

$DaemonJs = "packages/agent-core/src/daemon.js"
if (-not (Test-Path $DaemonJs)) {
    Write-Host "[1/3] Compiling AgentIDE packages..." -ForegroundColor Yellow
    npx tsc
    Write-Host "  ✔ Compiled" -ForegroundColor Green
} else {
    Write-Host "[1/3] Packages already compiled." -ForegroundColor Green
}

# ─── 2. Start daemon in background ───────────────────────────────────────────

Write-Host ""
Write-Host "[2/3] Starting AgentIDE Daemon on port 49000..." -ForegroundColor Yellow

# Create workspace dirs
if (-not (Test-Path ".workspace/agentide/db"))      { New-Item -ItemType Directory ".workspace/agentide/db" -Force | Out-Null }
if (-not (Test-Path ".workspace/agentide/reports")) { New-Item -ItemType Directory ".workspace/agentide/reports" -Force | Out-Null }

$daemonProc = Start-Process -FilePath "node" `
    -ArgumentList @("packages/agent-core/src/daemon.js", $Root) `
    -PassThru -WindowStyle Hidden

Write-Host "  ✔ Daemon PID: $($daemonProc.Id)" -ForegroundColor Green
Start-Sleep -Milliseconds 600   # Wait for socket to bind

# ─── 3. Launch interactive client ────────────────────────────────────────────

Write-Host ""
Write-Host "[3/3] Launching interactive client..." -ForegroundColor Yellow
Write-Host ""

try {
    node scripts/client.js
} finally {
    Write-Host ""
    Write-Host "  Stopping daemon (PID $($daemonProc.Id))..." -ForegroundColor DarkGray
    Stop-Process -Id $daemonProc.Id -Force -ErrorAction SilentlyContinue
    Write-Host "  Done. Goodbye!" -ForegroundColor Green
}
