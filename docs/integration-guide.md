# AgentIDE — Developer Integration Guide

## Integrating AgentIDE into a Real VS Code Fork

This guide explains exactly which files to modify when you have a real
`microsoft/vscode` clone and want to wire in AgentIDE.

---

## Step 1 — Run clone-and-patch.ps1

```powershell
./scripts/clone-and-patch.ps1
```

This script does everything automatically. Read on if you want to understand
what it does, or need to apply it manually.

---

## Step 2 — Manual file integration (if doing it by hand)

### workbench.common.main.ts

Find `src/vs/workbench/workbench.common.main.ts` in the clone.

Add these two lines anywhere in the file's import section:

```typescript
// AgentIDE — Autonomous agent services + workbench contributions
import 'vs/workbench/services/agentide/index.contribution';
import 'vs/workbench/contrib/agent/browser/agent.contribution';
```

### tsconfig.json paths

In `src/tsconfig.json`, verify the `paths` mapping includes:

```json
{
  "compilerOptions": {
    "paths": {
      "vs/*": ["*"]
    }
  }
}
```

This is the standard VS Code tsconfig — no changes needed.

---

## Step 3 — Settings schema

To add the `agentide.ai.allowCloudModels` setting to VS Code Settings UI,
edit `src/vs/workbench/contrib/preferences/browser/settingsLayout.ts` and
add an entry:

```typescript
{
  id: 'agentide',
  label: localize('agentide', 'AgentIDE'),
  settings: [
    'agentide.ai.allowCloudModels',
    'agentide.ai.defaultModel',
    'agentide.agent.maxIterations',
    'agentide.agent.maxRuntimeMs'
  ]
}
```

And register the schema in `src/vs/workbench/services/configuration/common/configurationRegistry.ts`:

```typescript
Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration)
  .registerConfiguration({
    id: 'agentide',
    title: 'AgentIDE',
    properties: {
      'agentide.ai.allowCloudModels': {
        type: 'boolean',
        default: false,
        description: 'Allow cloud LLM providers (OpenAI, Anthropic). Off by default — AgentIDE is local-first.'
      },
      'agentide.ai.defaultModel': {
        type: 'string',
        default: 'deepseek-coder-6.7b',
        description: 'Default reasoning engine model ID'
      },
      'agentide.agent.maxIterations': {
        type: 'number',
        default: 10,
        minimum: 1,
        maximum: 50,
        description: 'Maximum number of agent loop iterations per task'
      },
      'agentide.agent.maxRuntimeMs': {
        type: 'number',
        default: 300000,
        description: 'Maximum wall-clock time (ms) for a single agent task'
      }
    }
  });
```

---

## Step 4 — Electron main process: spawn daemon

In `src/main.js` (Electron main), add daemon auto-spawn:

```javascript
const { spawn } = require('child_process');
const path = require('path');

function startAgentDaemon(workspaceDir) {
    const daemonScript = path.join(__dirname, '../packages/agent-core/src/daemon.js');
    const daemon = spawn(process.execPath, [daemonScript, workspaceDir], {
        detached: false,
        stdio: ['ignore', 'pipe', 'pipe']
    });
    daemon.stdout.on('data', d => console.log('[daemon]', d.toString().trim()));
    daemon.stderr.on('data', d => console.error('[daemon]', d.toString().trim()));
    daemon.on('exit', code => console.log(`[daemon] exited: ${code}`));
    return daemon;
}

// Call after window is ready:
app.whenReady().then(() => {
    const ws = process.argv.find(a => !a.startsWith('-')) || process.cwd();
    global.agentDaemon = startAgentDaemon(ws);
});

app.on('will-quit', () => {
    if (global.agentDaemon) global.agentDaemon.kill();
});
```

---

## Step 5 — Icons & branding

Replace these assets in the fork:

| File | Description |
|---|---|
| `resources/win32/code.ico` | Windows taskbar icon |
| `resources/darwin/code.icns` | macOS dock icon |
| `resources/linux/code.png` | Linux icon |
| `src/vs/workbench/browser/media/workbench.css` | Add AgentIDE CSS vars |

The simplest approach is to use VS Code's existing icons and rely on
`product.json` for the branding text (already patched).

---

## Daemon Protocol

The AgentIDE workbench communicates with the daemon via newline-delimited JSON
over TCP socket on port 49000.

### Commands (workbench → daemon)

```json
{ "command": "start", "goal": "...", "targetFile": "app.py", "maxIterations": 10, "permissions": { ... } }
{ "command": "cancel" }
{ "command": "permissions", "permissions": { "shell_execute": true, ... } }
{ "command": "ping" }
```

### Events (daemon → workbench)

```json
{ "type": "pong" }
{ "type": "status", "data": { "state": "coding", "iterationsUsed": 2, "maxIterations": 10, ... } }
{ "type": "trace",  "data": { "type": "edit", "title": "...", "description": "...", "details": "..." } }
{ "type": "iteration", "data": { "iteration": 1, "plan": "...", "codeChanges": "...", "testOutput": "...", "isSuccess": false, "repairStrategy": "..." } }
{ "type": "finished", "data": { "success": true } }
{ "type": "cancelled" }
{ "type": "error", "data": { "message": "..." } }
```

---

## Adding a New Agent Tool

1. Open `packages/tool-runtime/src/runtime.ts`
2. Add a new method to `ToolRuntime` class
3. Expose it via the daemon's `handleRequest` switch statement in `packages/agent-core/src/daemon.ts`
4. Add a new command case in `AgentCoordinator.executeGoal`
5. Emit a trace event with `this.onTraceAdded({ type: 'tool', title: '...', description: '...' })`

---

## Adding a New LLM Provider

1. Open `packages/local-llm/src/discovery.ts`
2. Add a new scan function (e.g., `scanLMStudio`)
3. Return the provider object: `{ provider: 'lmstudio', url: 'http://localhost:1234', status: 'online', models: [...] }`
4. Add the request format to `ModelRouter.generateCompletion` in `router.ts`

---

## Benchmark Custom Problems

Edit `packages/benchmark-suite/src/benchmark.ts` — the `problems` array.
Each problem needs:

```typescript
{
    id: 11,
    name: 'Your Problem Name',
    goal: 'Plain-English goal passed to the agent planner',
    targetFile: 'app.py',          // or 'app.js', 'app.ts', etc.
    expectedFunction: 'func_name'  // Used for test validation
}
```
