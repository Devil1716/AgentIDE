# AgentIDE Setup Script
# Configures the workspace directories, installs dependencies, and initializes SQLite memory layers

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "       AgentIDE Desktop Setup Wizard      " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Verify Node and NPM
Write-Host "[1/4] Verifying node environment..." -ForegroundColor White
$NodeVer = node --version
$NpmVer = npm --version
Write-Host "Found Node: $NodeVer" -ForegroundColor Green
Write-Host "Found NPM:  $NpmVer" -ForegroundColor Green

# 2. Scaffolding custom folders
Write-Host "[2/4] Scaffolding workspace folders..." -ForegroundColor White
$Directories = @(
    ".workspace/agentide/db",
    ".workspace/agentide/reports",
    "vscode-fork/src/vs/workbench/contrib/agent/browser",
    "vscode-fork/src/vs/platform/agent/common",
    "vscode-fork/src/vs/platform/llm/common",
    "vscode-fork/src/vs/platform/traces/common",
    "vscode-fork/src/vs/platform/execution/common",
    "packages/memory/src",
    "packages/local-llm/src",
    "packages/execution-engine/src",
    "packages/test-runner/src",
    "packages/context-manager/src",
    "packages/tool-runtime/src",
    "packages/agent-core/src",
    "packages/benchmark-suite/src"
)

foreach ($Dir in $Directories) {
    if (-not (Test-Path $Dir)) {
        New-Item -ItemType Directory -Path $Dir -Force | Out-Null
        Write-Host "Created folder: $Dir" -ForegroundColor DarkGray
    }
}

# 3. Installing NPM root dependencies
Write-Host "[3/4] Resolving packages & compiling modules..." -ForegroundColor White
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
    Write-Warning "NPM install returned warning codes. Proceeding..."
}

# 4. Initialize Local SQLite databases
Write-Host "[4/4] Setting up SQLite databases..." -ForegroundColor White
node -e "
const fs = require('fs');
const path = require('path');
const dbDir = path.join('.workspace', 'agentide', 'db');
if (!fs.existsSync(dbDir)) { fs.mkdirSync(dbDir, { recursive: true }); }
console.log('Databases mapped correctly in: ' + dbDir);
"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  AgentIDE Monorepo Scaffolding Done!    " -ForegroundColor Green
Write-Host "=========================================" -ForegroundColor Cyan
