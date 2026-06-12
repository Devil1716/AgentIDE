# AgentIDE — Complete System Architecture

## Overview

AgentIDE is a **production-grade desktop IDE** forked directly from Microsoft's VS Code
source code. It runs on Electron and compiles to native executables:

| Platform | Binary |
|---|---|
| Windows | `AgentIDE.exe` (NSIS installer) |
| macOS | `AgentIDE.app` (DMG) |
| Linux | `AgentIDE.AppImage` |

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Electron Main Process                                  │
│   VS Code Window Manager · IPC Bridge · File System · Protocol Handler   │
└───────────────────────────┬─────────────────────────────────────────────┘
                            │  IPC / TCP Socket
┌───────────────────────────▼─────────────────────────────────────────────┐
│                   VS Code Renderer Process (Workbench)                   │
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────┐    │
│  │          Activity Bar — Agent Section (sparkle icon)            │    │
│  │                                                                  │    │
│  │  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐  │    │
│  │  │   Agent Panel    │  │ Iteration Viewer  │  │  Benchmark   │  │    │
│  │  │  (AgentViewPane) │  │(IterationViewPane)│  │  Runner      │  │    │
│  │  │                  │  │                  │  │(BenchmarkPane)│  │    │
│  │  │ • Goal input     │  │ • Attempt 1      │  │              │  │    │
│  │  │ • Model select   │  │   - Plan         │  │ • Model pick │  │    │
│  │  │ • Permissions    │  │   - Code diff    │  │ • 10 problem │  │    │
│  │  │ • Status panel   │  │   - Exec output  │  │   live table │  │    │
│  │  │ • Trace feed     │  │   - Fix strategy │  │ • Summary    │  │    │
│  │  └──────────────────┘  └──────────────────┘  └──────────────┘  │    │
│  └─────────────────────────────────────────────────────────────────┘    │
│                                                                          │
│  ┌─────────────── VS Code Platform Services (DI) ─────────────────┐    │
│  │  IAgentService   →  AgentService (TCP → Daemon)                 │    │
│  │  ILLMService     →  LLMService   (Discovery + Router)           │    │
│  │  ITracesService  →  TracesService (In-memory event log)         │    │
│  │  IExecutionService→  ExecutionService (Sandbox wrapper)         │    │
│  └─────────────────────────────────────────────────────────────────┘    │
└───────────────────────────┬─────────────────────────────────────────────┘
                            │ TCP Socket : 49000
┌───────────────────────────▼─────────────────────────────────────────────┐
│                     AgentIDE Daemon (Node.js)                            │
│                   packages/agent-core/src/daemon.ts                      │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────┐     │
│  │                    AgentCoordinator                             │     │
│  │                                                                  │     │
│  │  PLAN  →  CODE  →  REVIEW  →  EXECUTE  →  DEBUG  →  REPEAT     │     │
│  │                                                                  │     │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │     │
│  │  │ Planner  │ │  Coder   │ │ Reviewer │ │     Debugger     │  │     │
│  │  │  Agent   │ │  Agent   │ │  Agent   │ │      Agent       │  │     │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │     │
│  └────────────────────────────────────────────────────────────────┘     │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────┐       │
│  │  ToolRuntime — 10 Agent Tools                                 │       │
│  │  read_file · write_file · edit_file · search_workspace        │       │
│  │  run_terminal · run_tests · git_diff · create_file            │       │
│  │  delete_file · rename_file                                    │       │
│  └──────────────────────────────────────────────────────────────┘       │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────┐       │
│  │  ModelRouter — Local LLM Gateway                              │       │
│  │                                                                │       │
│  │  Discovery → Ollama (11434) · llama.cpp (8080) · vLLM (8000) │       │
│  │  Routing   → Benchmark DB picks best model per task type      │       │
│  │  Fallback  → Mock inference if no server online               │       │
│  └──────────────────────────────────────────────────────────────┘       │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────┐       │
│  │  Memory Layer                                                  │       │
│  │  SQLite (memory.db)   → episode store, pattern library        │       │
│  │  SQLite (benchmarks.db) → model benchmark results             │       │
│  └──────────────────────────────────────────────────────────────┘       │
└───────────────────────────┬─────────────────────────────────────────────┘
                            │ subprocess / venv
┌───────────────────────────▼─────────────────────────────────────────────┐
│               Execution Sandbox (packages/execution-engine)               │
│                                                                          │
│  Python: venv · subprocess · timeout (30s)                               │
│  Node:   child_process · --vm-modules · timeout                          │
│                                                                          │
│  Captures: stdout · stderr · exit code · runtimeMs                       │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Directory Structure

```
AgentIDE/
│
├── vscode-fork/                   ← AgentIDE-specific VS Code sources
│   └── src/vs/
│       ├── platform/
│       │   ├── agent/common/agent.ts        ← IAgentService interface
│       │   ├── llm/common/llm.ts            ← ILLMService interface
│       │   ├── traces/common/traces.ts      ← ITracesService interface
│       │   └── execution/common/execution.ts← IExecutionService interface
│       └── workbench/
│           ├── contrib/agent/browser/
│           │   ├── agent.contribution.ts    ← ViewContainer registration
│           │   ├── agentView.ts             ← Main Agent Panel
│           │   ├── agentIterationView.ts    ← Iteration Viewer
│           │   └── agentBenchmarkView.ts    ← Benchmark Runner
│           └── services/agentide/
│               ├── index.contribution.ts    ← DI registrations
│               ├── agentService.ts          ← IAgentService impl
│               ├── llmService.ts            ← ILLMService impl
│               ├── tracesService.ts         ← ITracesService impl
│               └── executionService.ts      ← IExecutionService impl
│
├── packages/
│   ├── agent-core/         ← AgentCoordinator + AgentDaemon (TCP server)
│   ├── local-llm/          ← ModelDiscovery + ModelRouter
│   ├── execution-engine/   ← Python/Node sandboxed execution
│   ├── tool-runtime/       ← 10 filesystem/shell agent tools
│   ├── memory/             ← SQLite episode + benchmark stores
│   ├── context-manager/    ← File context windowing
│   ├── test-runner/        ← pytest/jest integration
│   └── benchmark-suite/    ← 10-problem evaluation runner
│
├── scripts/
│   ├── clone-and-patch.ps1 ← Clone VS Code + apply patches (START HERE)
│   ├── build-fork.ps1      ← Compile TS (both monorepo + fork)
│   ├── run-dev.ps1         ← Launch in Electron dev mode
│   ├── run-demo.ps1        ← Demo without Electron (CLI only)
│   ├── package.ps1         ← Build distributable binaries
│   ├── setup.ps1           ← Initialize workspace + install deps
│   └── client.js           ← Interactive CLI for daemon testing
│
└── docs/
    └── architecture.md     ← This file
```

---

## Agent Loop

```
User enters goal: "Build BFS in Python"
         │
         ▼
    ┌─────────┐
    │ PLANNER │  → Breaks goal into step-by-step plan
    └────┬────┘
         │
         ▼
    ┌─────────┐
    │  CODER  │  → Generates SEARCH/REPLACE diff block
    └────┬────┘
         │
         ▼
    ┌──────────┐
    │ REVIEWER │  → Validates syntax, safety, format
    └────┬─────┘
         │ passed?
       YES│         NO → back to CODER
         ▼
    ┌──────────┐
    │ EXECUTOR │  → Applies diff, runs tests in sandbox
    └────┬─────┘
         │ tests pass?
       YES│         NO
         ▼           ▼
    SUCCESS      ┌──────────┐
                 │ DEBUGGER │  → Analyzes error, generates fix strategy
                 └────┬─────┘
                      │
                      └──────→ back to CODER (next iteration)

Max budget: iterations · runtime · tokens
On budget exceeded: generate failure report in .workspace/agentide/reports/
```

---

## Local LLM Support

| Provider | Port | Protocol | Auto-discovered |
|---|---|---|---|
| Ollama | 11434 | REST `/api/generate` | ✅ |
| llama.cpp server | 8080 | OpenAI-compatible | ✅ |
| vLLM | 8000 | OpenAI-compatible | ✅ |

**Model benchmarks** are stored in SQLite. The router picks the statistically
best model for each task type (planning, algorithms, refactoring, web_scraping).

Cloud models are **OFF by default**. The Agent Panel shows `Local Only Mode`.
Enable via: Settings → AI → Allow Cloud Models.

---

## Getting Started

### Prerequisites

- Node.js ≥ 20
- Git
- Yarn (`npm install -g yarn`)
- Python ≥ 3.9

### Quick Demo (no Electron needed)

```powershell
cd AgentIDE
./scripts/setup.ps1        # Install deps + scaffold
./scripts/run-demo.ps1     # Start daemon + interactive CLI
```

### Full Desktop Build

```powershell
cd AgentIDE
./scripts/setup.ps1                # Step 1: install monorepo deps
./scripts/clone-and-patch.ps1     # Step 2: clone vscode + apply patches
./scripts/build-fork.ps1          # Step 3: compile everything
./scripts/run-dev.ps1             # Step 4: launch in Electron dev mode
./scripts/package.ps1             # Step 5: build distributable
```

---

## Keyboard Shortcuts

| Action | Shortcut |
|---|---|
| Focus Agent Panel | `Ctrl+Shift+A` |
| Focus Iteration Viewer | `Ctrl+Shift+I` |
| Focus Benchmark Runner | `Ctrl+Shift+B` |
| Cancel Running Task | `Ctrl+Escape` |
| Toggle Cloud Models | Command Palette → "AgentIDE: Toggle" |

---

## Design Principles

1. **Local First** — no cloud account required; full functionality offline
2. **VS Code Native** — agents live as workbench contributions, not extensions
3. **Observable** — every action traced; full iteration history preserved  
4. **Budgeted** — hard stops on iterations, runtime, and tokens
5. **Self-healing** — failure reports auto-generated; memory learns from success

---

*Inspired by Cursor, Windsurf, Devin, Raycast, and Linear.*
*Built on VS Code 1.90.x (MIT Licensed).*
