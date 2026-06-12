# Quick Implementation Tasks - Interactive AI Code Agent

This is a streamlined task list focused on getting the interactive agent working. Tasks are organized by priority and dependencies.

---

## 🔥 CRITICAL PATH - MVP (Do These First)

### Phase 1: Core Backend Events (2-3 hours)

- [ ] **Task 1.1: Implement proposal event emission in AgentCoordinator**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `proposeChange(diffBlock: string, targetFile: string): Promise<boolean>` method
    2. Before calling `this.toolRuntime.editFileDiff()` in `executeGoal()`, call `proposeChange()`
    3. Emit proposal event via daemon with proposalId, targetFilePath, diffBlock, linesAdded, linesRemoved
    4. If permission gate requires approval, wait for user response before proceeding
    5. Return true if approved, false if rejected
  - Requirements: 2.1, 2.2, 2.3

- [ ] **Task 1.2: Implement tool call event emission wrapper**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `executeToolWithEvent(toolName: string, args: Record<string, unknown>): Promise<unknown>` method
    2. Emit tool_call event with toolCallId, toolName, inputArgs, startTime
    3. Execute actual tool via ToolRuntime
    4. Emit updated tool_call event with output/error, endTime, duration
    5. Wrap all existing ToolRuntime calls (runTests, editFileDiff) with this wrapper
  - Requirements: 3.1, 3.2, 3.6

- [ ] **Task 1.3: Add permission gate enforcement to ToolRuntime**
  - Location: `packages/tool-runtime/src/runtime.ts`
  - What to do:
    1. Add `checkPermission(action: 'file_edit' | 'terminal' | 'file_delete' | 'api_call'): Promise<boolean>` method
    2. Check current permission state
    3. If disabled, emit approval request event and await user decision
    4. Return true if approved/auto-allowed, false if rejected
    5. Call `checkPermission()` in editFileDiff before applying changes
  - Requirements: 4.3, 4.4, 4.5, 4.8

### Phase 2: Basic Agent_Panel UI (4-6 hours)

- [ ] **Task 2.1: Create Agent_Panel webview container**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/agentPanel.ts`
  - What to do:
    1. Create new folder structure: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/`
    2. Create AgentPanelView class extending ViewPane
    3. Register view in package.json contributions
    4. Set up HTML webview content
    5. Establish SSE connection to `http://localhost:49000/events`
    6. Add event listener for all SSE event types
    7. Dispatch events to UI handlers
  - Requirements: 1.1, 1.2
  - Files to create:
    - `agentPanel.ts` - Main view class
    - `agentPanel.contribution.ts` - Registration
    - `agentPanelView.html` - Webview HTML template
    - `agentPanelView.css` - Styles using VS Code CSS variables

- [ ] **Task 2.2: Implement Chat_Thread with message bubbles**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/chatThread.ts`
  - What to do:
    1. Create ChatThread class
    2. Render message log container with `role="log"` and `aria-live="polite"`
    3. Add methods: `appendMessage(sender, content, timestamp)`, `appendSystemMessage(content)`
    4. Style user messages (blue, right), agent messages (gray, left), system messages (centered)
    5. Add timestamp display (HH:MM:SS format)
    6. Implement auto-scroll to bottom on new messages
  - Requirements: 1.2, 10.3

- [ ] **Task 2.3: Implement persistent text input field**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/inputField.ts`
  - What to do:
    1. Create input field with label "Ask the agent…"
    2. Set maxLength=4000
    3. Add Enter key and Send button handlers
    4. Validate input (reject empty/whitespace-only)
    5. Display validation hint below field on error
    6. Keep enabled during active sessions
    7. On submit: append to chat thread, send POST to `/start` endpoint
    8. Display inline error if daemon rejects message
  - Requirements: 1.1, 1.5, 1.6

- [ ] **Task 2.4: Implement Inline_Diff_Viewer component**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/diffViewer.ts`
  - What to do:
    1. Create DiffViewer class
    2. Parse SEARCH/REPLACE diff blocks
    3. Render diff with:
       - Header: file path, "+X -Y" stats
       - Body: added lines (green bg), removed lines (red bg), context (gray)
       - Actions: Apply, Reject, Edit Before Apply buttons
    4. On Apply: send POST to daemon with approval
    5. On Reject: send POST to daemon with rejection
    6. On Edit Before Apply: call VS Code diff editor API
    7. Disable buttons after decision, show "Applied" or "Rejected" label
    8. If auto-apply enabled, show 3-second notice instead of buttons
  - Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9

- [ ] **Task 2.5: Implement Tool_Call_Card component**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/toolCallCard.ts`
  - What to do:
    1. Create ToolCallCard class
    2. Render collapsed card showing: tool name, summary (≤80 chars), execution time
    3. Add expand/collapse toggle on header click or Space key
    4. Set aria-expanded attribute
    5. While executing: show spinner + elapsed time counter (update every 100ms)
    6. On completion: show final duration
    7. On error: show red error badge, full error in expanded view
  - Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 10.4

- [ ] **Task 2.6: Implement Permission_Gate toggles**
  - Location: `vscode-source/src/vs/workbench/contrib/agentPanel/browser/permissionGate.ts`
  - What to do:
    1. Create PermissionGate class
    2. Render 4 checkboxes: Apply File Edits, Run Terminal Commands, Delete Files, Call External APIs
    3. Default all to checked
    4. On toggle change: send POST to `/permissions` endpoint
    5. Store current permission state
  - Requirements: 4.1, 4.2, 4.6

### Phase 3: Connect Backend to Frontend (1-2 hours)

- [ ] **Task 3.1: Wire up proposal approval flow**
  - Locations: 
    - `packages/agent-core/src/coordinator.ts`
    - `packages/agent-core/src/daemon.ts`
    - Agent_Panel UI
  - What to do:
    1. Add `/approve` and `/reject` endpoints to Daemon
    2. Store pending proposals in Daemon with Map<proposalId, resolve/reject callbacks>
    3. When proposal event emitted, store callback and wait
    4. When user clicks Apply/Reject in UI, POST to `/approve` or `/reject` with proposalId
    5. Daemon resolves/rejects the stored callback
    6. AgentCoordinator continues or retries based on response
  - Requirements: 2.1, 2.5, 2.6

- [ ] **Task 3.2: Add iteration counter to Chat_Thread header**
  - Location: Agent_Panel UI
  - What to do:
    1. Add header div above Chat_Thread
    2. Listen for status events
    3. Display "Iteration N of M" based on iterationsUsed and maxIterations
    4. Update on each iteration event
  - Requirements: 5.5

---

## 🎯 PHASE 2 - Enhanced Features (Do After MVP Works)

### Session Management & Slash Commands (3-4 hours)

- [ ] **Task 4.1: Implement /refine command parsing**
  - Location: Agent_Panel inputField.ts
  - What to do:
    1. Detect messages starting with "/refine "
    2. Validate text is 1-2000 chars
    3. Display validation error if invalid
    4. Display "No active session" if no session active
    5. Send refined goal to `/refine` endpoint (create this endpoint)
  - Requirements: 8.1, 8.2, 8.3

- [ ] **Task 4.2: Implement /cancel command**
  - Location: Agent_Panel inputField.ts
  - What to do:
    1. Detect "/cancel" message
    2. Send POST to `/cancel` endpoint
    3. Display cancellation notice in chat thread
    4. Return input field to idle state
  - Requirements: 8.5, 8.6

- [ ] **Task 4.3: Implement /status command**
  - Location: Agent_Panel inputField.ts
  - What to do:
    1. Detect "/status" message
    2. Render status card showing current phase, iterations, elapsed time (HH:MM:SS)
    3. Display "No active session" if no session active
  - Requirements: 8.7, 8.8

- [ ] **Task 4.4: Implement refineGoal() in AgentCoordinator**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `refineGoal(newGoal: string): Promise<void>` method
    2. Update activeSession.goalText
    3. Discard current planner output
    4. Restart planning with updated goal
    5. Emit "Goal updated" system message event
  - Requirements: 8.1, 8.4

- [ ] **Task 4.5: Implement appendMessage() for follow-ups**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `appendMessage(message: string): Promise<void>` method
    2. Append to activeSession.messageHistory
    3. Continue task planning without resetting session state
    4. Preserve sessionId and iteration count
  - Requirements: 1.4

### Context Management (3-4 hours)

- [ ] **Task 5.1: Implement Context_Manager with token counting**
  - Location: `packages/context-manager/src/manager.ts`
  - What to do:
    1. Install tiktoken library: `npm install tiktoken`
    2. Implement token counting for IContextEntry
    3. Add methods: `addEntry()`, `removeEntry()`, `getUtilization()`, `touchEntry()`
    4. Maintain contextWindow array with entries
  - Requirements: 6.5

- [ ] **Task 5.2: Implement LRU eviction**
  - Location: `packages/context-manager/src/manager.ts`
  - What to do:
    1. Add `evictToThreshold(threshold: number, modelTokenLimit: number): IContextEntry[]` method
    2. Sort entries by lastAccessedTime (ascending)
    3. Evict file-type entries only (preserve message, planning, workspace_structure)
    4. Evict one at a time until utilization drops below 70%
  - Requirements: 6.5

- [ ] **Task 5.3: Add search_workspace tool**
  - Location: `packages/tool-runtime/src/runtime.ts`
  - What to do:
    1. Add `searchWorkspace(rootPath: string): Promise<{files: string[], symbols: ISymbolInfo[]}>` method
    2. Scan workspace directory recursively
    3. Extract exported functions, classes, interfaces (use regex or TypeScript compiler API)
    4. Add 30-second timeout with partial results fallback
    5. Return file list and symbol array
  - Requirements: 6.1, 6.6

- [ ] **Task 5.4: Add read_file tool**
  - Location: `packages/tool-runtime/src/runtime.ts`
  - What to do:
    1. Add `readFile(filePath: string): Promise<{success: boolean, content?: string, error?: string}>` method
    2. Read file contents using fs.readFileSync
    3. Handle errors (not found, permission denied)
    4. Return success flag with content or error message
  - Requirements: 6.3, 6.4

- [ ] **Task 5.5: Integrate context loading in AgentCoordinator**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `loadWorkspaceContext(): Promise<void>` method
    2. Call `this.toolRuntime.searchWorkspace()` at session start
    3. Add results to contextWindow as IContextEntry[]
    4. Pass context to ModelRouter system prompt for all LLM calls
    5. Emit context_warning if search returns zero results or times out
  - Requirements: 6.1, 6.2, 6.6

### Episode Storage & History (2-3 hours)

- [ ] **Task 6.1: Create SQLite episode store schema**
  - Location: `packages/agent-core/src/episodeStore.ts` (new file)
  - What to do:
    1. Create EpisodeStore class
    2. Define SQL schema for episodes table (see design.md for schema)
    3. Create indexes on timestamp and outcome
    4. Add `initialize()` method to create table if not exists
  - Requirements: 7.1, 7.3

- [ ] **Task 6.2: Implement episode write and query methods**
  - Location: `packages/agent-core/src/episodeStore.ts`
  - What to do:
    1. Add `saveEpisode(record: IEpisodeRecord): Promise<void>` method
    2. Add `loadRecentSuccessful(limit: number): Promise<IEpisodeRecord[]>` method
    3. Add `loadAllEpisodes(): Promise<IEpisodeRecord[]>` method
    4. Handle write failures gracefully (log error, don't throw)
  - Requirements: 7.1, 7.2, 7.6

- [ ] **Task 6.3: Integrate episode storage in AgentCoordinator**
  - Location: `packages/agent-core/src/coordinator.ts`
  - What to do:
    1. Add `saveEpisode(outcome: 'success' | 'failure' | 'cancelled'): Promise<void>` method
    2. Call at session conclusion
    3. Add `loadEpisodeHistory(): Promise<IEpisodeRecord[]>` method
    4. Call at session start, include summaries (≤150 tokens) in LLM system prompt
  - Requirements: 7.1, 7.2

- [ ] **Task 6.4: Implement session history view UI**
  - Location: Agent_Panel UI
  - What to do:
    1. Add "View History" button
    2. On click, fetch episodes from new `/history` endpoint (create this)
    3. Switch Chat_Thread to read-only history mode
    4. List past sessions sorted by timestamp descending
    5. On select, display full chat thread replay
  - Requirements: 7.4, 7.5

### Model Discovery & Selection (2-3 hours)

- [ ] **Task 7.1: Extend ModelRouter with model discovery**
  - Location: `packages/local-llm/src/router.ts`
  - What to do:
    1. Add `discoverModels(): Promise<IModelInfo[]>` method
    2. Check localhost:11434 for Ollama
    3. Check localhost:1234 for LMStudio
    4. Check for OpenAI/Anthropic API keys in env
    5. Return array of IModelInfo
  - Requirements: 9.1, 9.2, 9.5

- [ ] **Task 7.2: Implement dynamic model selection**
  - Location: `packages/local-llm/src/router.ts`
  - What to do:
    1. Add `selectActiveModel(modelName: string): Promise<void>` method
    2. Add `getAvailableModels(): IModelInfo[]` method
    3. Route generateCompletion calls to selected model
    4. Ensure in-flight calls complete with previous model
  - Requirements: 9.2, 9.3

- [ ] **Task 7.3: Add model timeout detection**
  - Location: `packages/local-llm/src/router.ts`
  - What to do:
    1. Add 10-second timeout to generateCompletion()
    2. Cancel in-flight call on timeout
    3. Emit model_unavailable event to daemon
  - Requirements: 9.6, 9.7

- [ ] **Task 7.4: Add periodic rediscovery**
  - Location: `packages/local-llm/src/router.ts`
  - What to do:
    1. Set up 30-second interval for rescanning providers
    2. Emit model_discovered events when new models available
    3. Update Agent_Panel selector within 2 seconds
  - Requirements: 9.2

- [ ] **Task 7.5: Implement model selector UI**
  - Location: Agent_Panel UI
  - What to do:
    1. Add dropdown above chat thread
    2. Populate from model discovery events
    3. Select first model by default
    4. On change, send POST to `/selectModel` endpoint (create this)
    5. Display "No local model available" warning if all fail
  - Requirements: 9.1, 9.4

### Accessibility & Keyboard (1-2 hours)

- [ ] **Task 8.1: Add Ctrl+Shift+A keyboard shortcut**
  - Location: Agent_Panel keybindings
  - What to do:
    1. Register keyboard shortcut in VS Code
    2. Focus input field on activation
    3. Display visible focus indicator (2px outline, --vscode-focusBorder)
  - Requirements: 10.1

- [ ] **Task 8.2: Implement Tab navigation for proposal buttons**
  - Location: Inline_Diff_Viewer component
  - What to do:
    1. Make Apply/Reject/Edit buttons keyboard reachable
    2. Enable Enter key activation
    3. Return focus to input field after action completes
  - Requirements: 10.2

- [ ] **Task 8.3: Add debug card component**
  - Location: Agent_Panel UI
  - What to do:
    1. Create DebugCard class
    2. Render error message truncated to ≤200 chars with expand option
    3. Display full fix strategy text
    4. Show error badge for failed attempts
  - Requirements: 5.4

---

## 🧪 PHASE 3 - Testing (Optional, Do Last)

- [ ] **Task 9.1: Set up property-based testing infrastructure**
  - Install fast-check: `npm install --save-dev fast-check @types/fast-check`
  - Create test generators for common data types
  - Set up test runner for 100 iterations per property

- [ ] **Task 9.2: Write unit tests for core components**
  - Agent_Panel components
  - Daemon endpoints
  - AgentCoordinator methods
  - Context_Manager logic
  - ModelRouter discovery

- [ ] **Task 9.3: Write integration tests**
  - VS Code diff editor integration
  - Pseudoterminal integration
  - SQLite episode store

---

## 🚀 How to Build and Run

### Build the IDE
```powershell
cd vscode-source
npm install
npm run watch  # or yarn watch
```

### Start the Daemon
```powershell
cd AgentIDE
npm run daemon
```

### Launch the IDE
```powershell
# From vscode-source directory
./scripts/code.bat  # Windows
# or
./scripts/code.sh   # Linux/Mac
```

### Verify Everything Works
1. Open AgentIDE (it should launch from vscode-source)
2. Open the Agent panel (View → Agent)
3. Type a goal in the input field
4. Check that the daemon receives the request (watch console)
5. Watch for SSE events in the Agent panel

---

## 📚 Key Files Reference

| File | Purpose |
|------|---------|
| `packages/agent-core/src/daemon.ts` | HTTP server, SSE events, endpoints |
| `packages/agent-core/src/coordinator.ts` | Agent pipeline orchestration |
| `packages/agent-core/src/types.ts` | All TypeScript interfaces |
| `packages/tool-runtime/src/runtime.ts` | Tool execution, permission gates |
| `packages/local-llm/src/router.ts` | LLM model routing |
| `packages/context-manager/src/manager.ts` | Context window management |
| `vscode-source/src/vs/workbench/contrib/agentPanel/` | Agent_Panel UI (to be created) |

---

## ⚡ Quick Win Checklist

To get a working demo as fast as possible, do these 10 tasks in order:

1. ✅ Task 1.1 - Proposal event emission
2. ✅ Task 1.2 - Tool call event wrapper
3. ✅ Task 1.3 - Permission gate enforcement
4. ✅ Task 2.1 - Agent_Panel webview container
5. ✅ Task 2.2 - Chat_Thread with messages
6. ✅ Task 2.3 - Text input field
7. ✅ Task 2.4 - Inline_Diff_Viewer
8. ✅ Task 2.5 - Tool_Call_Card
9. ✅ Task 2.6 - Permission toggles
10. ✅ Task 3.1 - Wire up proposal approval flow

After these 10 tasks, you'll have an interactive agent that shows you changes before applying them and lets you approve/reject each one!
