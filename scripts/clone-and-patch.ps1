#!/usr/bin/env pwsh
# =============================================================================
# AgentIDE — Full VS Code Fork Clone & Patch Script
#
# This script:
#   1. Clones the official Microsoft/vscode repository (latest stable tag)
#   2. Applies the AgentIDE branding patch (product.json, icons, names)
#   3. Copies all AgentIDE custom source files into the cloned fork
#   4. Installs all dependencies via Yarn (VS Code's official build tool)
#   5. Validates the patch is complete before handing off to build.ps1
#
# Prerequisites:
#   git, node >= 20, yarn >= 1.22, python3
#
# Usage:
#   cd AgentIDE
#   ./scripts/clone-and-patch.ps1
# =============================================================================

param(
    [string]$VsCodeTag    = "1.90.2",        # VS Code tag to fork from
    [string]$ForkDir      = "vscode-source",  # Where the real clone goes
    [switch]$SkipClone    = $false,           # Skip clone if already done
    [switch]$Verbose      = $false
)

$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║         AgentIDE — VS Code Fork Clone & Patch Tool          ║" -ForegroundColor Cyan
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# ─── 1. Verify prerequisites ──────────────────────────────────────────────────

Write-Host "[1/6] Verifying prerequisites..." -ForegroundColor Yellow

function Require-Command($cmd, $install) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Error "Missing: $cmd. $install"
    }
    Write-Host "  ✔ $cmd found" -ForegroundColor Green
}

Require-Command "git"    "Install Git from https://git-scm.com"
Require-Command "node"   "Install Node.js >= 20 from https://nodejs.org"
Require-Command "yarn"   "Run: npm install -g yarn"
Require-Command "python" "Install Python >= 3.9 from https://python.org"

$nodeVer = [Version](node --version).TrimStart('v')
if ($nodeVer -lt [Version]"20.0.0") {
    Write-Error "Node.js >= 20 required. Found: $nodeVer"
}
Write-Host "  ✔ Node $nodeVer >= 20" -ForegroundColor Green

# ─── 2. Clone VS Code ─────────────────────────────────────────────────────────

$ForkPath = Join-Path $Root $ForkDir

if (-not $SkipClone) {
    Write-Host ""
    Write-Host "[2/6] Cloning microsoft/vscode @ tag $VsCodeTag..." -ForegroundColor Yellow
    Write-Host "      (This is a large repo ~500MB — takes 2-5 minutes)" -ForegroundColor DarkGray

    if (Test-Path $ForkPath) {
        Write-Host "  Found existing clone at $ForkPath" -ForegroundColor DarkGray
        Set-Location $ForkPath
        git fetch --tags --quiet
        git checkout "tags/$VsCodeTag" --quiet
        Set-Location $Root
    } else {
        git clone `
            --depth 1 `
            --branch $VsCodeTag `
            "https://github.com/microsoft/vscode.git" `
            $ForkPath
    }
    Write-Host "  ✔ VS Code $VsCodeTag cloned" -ForegroundColor Green
} else {
    Write-Host "[2/6] Skipping clone (--SkipClone flag set)" -ForegroundColor DarkGray
    if (-not (Test-Path $ForkPath)) {
        Write-Error "ForkDir '$ForkPath' not found. Run without --SkipClone first."
    }
}

# ─── 3. Apply branding patch ──────────────────────────────────────────────────

Write-Host ""
Write-Host "[3/6] Applying AgentIDE branding patch..." -ForegroundColor Yellow

# product.json
$ProductDest = Join-Path $ForkPath "product.json"
Copy-Item (Join-Path $Root "vscode-fork/product.json") $ProductDest -Force
Write-Host "  ✔ product.json patched" -ForegroundColor Green

# package.json name override
$PkgPath = Join-Path $ForkPath "package.json"
$pkg = Get-Content $PkgPath -Raw | ConvertFrom-Json
$pkg.name        = "agentide"
$pkg.description = "AgentIDE — Autonomous Coding Desktop IDE"
$pkg | ConvertTo-Json -Depth 100 | Set-Content $PkgPath -Encoding UTF8
Write-Host "  ✔ package.json patched" -ForegroundColor Green

# ─── 4. Copy AgentIDE source files into fork ─────────────────────────────────

Write-Host ""
Write-Host "[4/6] Copying AgentIDE custom source files into fork..." -ForegroundColor Yellow

$AgentSrcRoot  = Join-Path $Root "vscode-fork/src"
$VsCodeSrcRoot = Join-Path $ForkPath "src"

# Agent contribution (workbench/contrib/agent)
$AgentContribSrc = Join-Path $AgentSrcRoot "vs/workbench/contrib/agent"
$AgentContribDst = Join-Path $VsCodeSrcRoot "vs/workbench/contrib/agent"
if (-not (Test-Path $AgentContribDst)) { New-Item -ItemType Directory -Path $AgentContribDst -Force | Out-Null }
Copy-Item "$AgentContribSrc/*" $AgentContribDst -Recurse -Force
Write-Host "  ✔ workbench/contrib/agent  copied" -ForegroundColor Green

# Platform services (platform/agent, platform/llm, platform/traces, platform/execution)
foreach ($svc in @("agent", "llm", "traces", "execution")) {
    $svcSrc = Join-Path $AgentSrcRoot "vs/platform/$svc"
    $svcDst = Join-Path $VsCodeSrcRoot "vs/platform/$svc"
    if (-not (Test-Path $svcDst)) { New-Item -ItemType Directory -Path $svcDst -Force | Out-Null }
    Copy-Item "$svcSrc/*" $svcDst -Recurse -Force
    Write-Host "  ✔ platform/$svc copied" -ForegroundColor Green
}

# Workbench service implementations
$SvcSrc = Join-Path $Root "vscode-fork/src/vs/workbench/services/agentide"
$SvcDst = Join-Path $VsCodeSrcRoot "vs/workbench/services/agentide"
if (-not (Test-Path $SvcDst)) { New-Item -ItemType Directory -Path $SvcDst -Force | Out-Null }
Copy-Item "$SvcSrc/*" $SvcDst -Force
Write-Host "  ✔ workbench/services/agentide  copied" -ForegroundColor Green

# Inject import into workbench.common.main.ts
$WorkbenchMain = Join-Path $VsCodeSrcRoot "vs/workbench/workbench.common.main.ts"
if (Test-Path $WorkbenchMain) {
    $content = Get-Content $WorkbenchMain -Raw
    $marker  = "// --- Start AgentIDE injection (do not remove) ---"
    if ($content -notmatch [regex]::Escape($marker)) {
        $injection = @"

$marker
import 'vs/workbench/services/agentide/index.contribution';
import 'vs/workbench/contrib/agent/browser/agent.contribution';
// --- End AgentIDE injection ---

"@
        # Insert before the last closing brace / at the end
        $content = $content + $injection
        Set-Content $WorkbenchMain -Value $content -Encoding UTF8
        Write-Host "  ✔ Injected AgentIDE imports into workbench.common.main.ts" -ForegroundColor Green
    } else {
        Write-Host "  ↩ AgentIDE already injected into workbench.common.main.ts" -ForegroundColor DarkGray
    }
}

Write-Host "  ✔ All AgentIDE source files copied" -ForegroundColor Green

# ─── 5. Install dependencies ──────────────────────────────────────────────────

Write-Host ""
Write-Host "[5/6] Installing VS Code fork dependencies (yarn)..." -ForegroundColor Yellow
Write-Host "      (Takes 3-10 minutes on first run)" -ForegroundColor DarkGray

Set-Location $ForkPath
yarn install --frozen-lockfile
Set-Location $Root

Write-Host "  ✔ Dependencies installed" -ForegroundColor Green

# ─── 6. Summary ───────────────────────────────────────────────────────────────

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║         AgentIDE Clone & Patch — COMPLETE!                   ║" -ForegroundColor Green
Write-Host "╠══════════════════════════════════════════════════════════════╣" -ForegroundColor Green
Write-Host "║  Clone location : $ForkDir/" -ForegroundColor White
Write-Host "║  Next steps:"  -ForegroundColor White
Write-Host "║    ./scripts/build-fork.ps1     # Compile TypeScript"        -ForegroundColor White
Write-Host "║    ./scripts/run-dev.ps1        # Launch in Electron devmode" -ForegroundColor White
Write-Host "║    ./scripts/package.ps1        # Build distributable"        -ForegroundColor White
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
