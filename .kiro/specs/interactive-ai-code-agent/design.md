# Design Document: Interactive AI Code Agent

## Overview

This design transforms AgentIDE's autonomous agent from a silent background loop into a fully interactive, conversational code-generation experience. The current architecture runs a one-shot Planner → Coder → Reviewer → Executor → Debugger pipeline driven by a single goal string. This feature replaces that model with a continuous, bidirectional session where users can:

- Submit goals and follow-up messages through a chat interface
- Review and approve/reject proposed code changes before they touch the filesystem
- See every tool invocation with full argument and result transparency
- Control which actions require manual approval via per-session permission gates
- Watch the agent debug itself through multiple iterations with visible progress
- Reference files by name to pull them into the agent's context window
- Refine the goal mid-session or cancel execution at any time
- Choose which local or cloud LLM model powers the agent
- Access the full history of past sessions for continuity

The design maintains the existing AgentCoordinator pipeline while introducing a new event-driven protocol between the Agent_Panel (VS Code sidebar) and the Daemon (TCP server), enabling the user to steer the agent at every decision point.

## Architecture

### High-Level Components

```mermaid
graph TB
    User[User] -->|Chat Input| AgentPanel[Agent_Panel<br/>VS Code Webview]
    AgentPanel -->|HTTP POST<br/>/start, /cancel<br/>/permissions| Daemon[Daemon<br/>TCP Server :49000]
    Daemon -->|SSE Events<br/>proposal, tool_call<br/>debug_start, status| AgentPanel
    Daemon -->|Orchestrates| Coordinator[AgentCoordinator<br/>Pipeline Manager]
    Coordinator -->|LLM Calls| ModelRouter[ModelRouter<br/>packages/local-llm]
    Coordinator -->|Tool Execution| ToolRuntime[ToolRuntime<br/>packages/tool-runtime]
    Coordinator -->|Context Mgmt| ContextMgr[Context_Manager<br/>packages/context-manager]
    Coordinator -->|Episode Storage| EpisodeStore[(SQLite<br/>Episode Store)]
    ModelRouter -->|Inference| LocalLLM[Local LLM<br/>Ollama/LMStudio]
    ModelRouter -->|Inference<br/>if enabled| CloudLLM[Cloud LLM<br/>OpenAI/Anthropic]
    ToolRuntime -->|File I/O<br/>Terminal Exec| Workspace[Workspace<br/>Filesystem]
```

### Component Responsibilities

**Agent_Panel** (VS Code Webview in sidebar):
- Renders the Chat_Thread (messages, proposals, tool cards, debug cards)
- Captures user input and command messages (/refine, /cancel, /status)
- Displays Inline_Diff_Viewer for Change_Proposals with Approve/Reject/Edit actions
- Renders Tool_Call_Cards with expand/collapse and execution timing
- Manages Permission_Gate toggles (Apply File Edits, Run Terminal Commands, Delete Files, Call External APIs)
- Provides model selector UI populated from ModelRouter discovery
- Supports keyboard navigation and screen reader accessibility
- Maintains read-only history view for past sessions

**Daemon** (TCP server on localhost:49000):
- Accepts HTTP POST requests: /start, /cancel, /permissions, /terminal_result
- Streams Server-Sent Events (SSE) to connected clients via /events endpoint
- Instantiates and orchestrates AgentCoordinator
- Bridges terminal command execution between coordinator and VS Code Pseudoterminal
- Broadcasts events: status, trace, iteration, proposal, tool_call, debug_start, budget_exceeded, cancelled, finished, model_unavailable, context_warning, apply_error

**AgentCoordinator** (packages/agent-core/src/coordinator.ts):
- Executes the Planner → Coder → Reviewer → Executor → Debugger pipeline
- Maintains Agent_Session state (goal, context window, iteration count, message history)
- Emits events to Daemon at key decision points (before disk writes, tool calls, debug phase)
- Respects Permission_Gate settings for file edits, terminal commands, file deletions, API calls
- Invokes search_workspace tool at session start for codebase context
- Invokes Context_Manager when context window exceeds 70% of token limit
- Passes gathered context to ModelRouter system prompt for all LLM calls
- Writes episode records to SQLite store on session conclusion (success or failure)
- Queries SQLite store for 5 most-recent successful episodes at session start
- Handles goal refinement via /refine command (updates goal, discards planner output, restarts planning)
- Handles cancellation via /cancel command (aborts iteration, terminates tool calls and subprocesses)

**ModelRouter** (packages/local-llm/src/router.ts):
- Discovers available LLM providers (Ollama, LMStudio, OpenAI, Anthropic) at startup and runtime
- Routes generateCompletion requests to the actively selected model
- Maintains model configuration (provider, URL, allow cloud flag)
- Emits model_unavailable event if selected model fails to respond within 10 seconds
- Broadcasts model discovery updates to Agent_Panel for selector UI refresh

**ToolRuntime** (packages/tool-runtime/src/runtime.ts):
- Executes registered agent tools (read_file, edit_file_diff, run_tests, search_workspace)
- Enforces Permission_Gate restrictions before executing gated actions
- Returns execution results to AgentCoordinator
- Delegates terminal command execution to Daemon for Pseudoterminal integration

**Context_Manager** (packages/context-manager):
- Monitors context window token utilization for active Agent_Session
- Evicts file contents from context window (least-recently-used first) when utilization exceeds 70%
- Preserves message history and core planning context during eviction

**Episode Store** (SQLite database):
- Stores episode records with fields: sessionId, goalText, outcome (success/failure), filePathsModified, testResultSummary, iterationCount, errorMessage, timestamp
- Supports queries for most-recent successful episodes (used for session history context)
- Provides read-only access to full Chat_Thread history for past sessions

### Communication Flow

1. **Session Initiation**: User submits goal in Agent_Panel → Agent_Panel sends POST /start {goal, targetFile, maxIterations, permissions} → Daemon instantiates AgentCoordinator.executeGoal()
2. **Event Streaming**: AgentCoordinator emits events → Daemon broadcasts via SSE → Agent_Panel updates Chat_Thread UI in real-time
3. **Change Approval**: Coder produces diff → AgentCoordinator emits `proposal` event → Agent_Panel renders Inline_Diff_Viewer → User clicks Approve/Reject → Agent_Panel sends decision → AgentCoordinator applies or discards
4. **Follow-Up Messages**: User types message → Agent_Panel sends POST /start {goal: concatenated history + new message} → AgentCoordinator appends to session context
5. **Permission Updates**: User toggles permission → Agent_Panel sends POST /permissions {permissionObject} → AgentCoordinator updates ToolRuntime permissions
6. **Session Termination**: AgentCoordinator reaches success/failure/cancellation → emits `finished` or `cancelled` event → writes episode record → Agent_Panel returns to idle state

## Components and Interfaces

### Agent_Panel (VS Code Webview)

**Location**: New file at `packages/vscode-extension/src/views/AgentViewPane.ts`

**Responsibilities**:
- Render Chat_Thread with message bubbles, Inline_Diff_Viewers, Tool_Call_Cards, debug cards, system messages
- Capture text input from persistent input field (max 4000 characters)
- Validate input (reject empty/whitespace-only, enforce length limits for /refine command)
- Send HTTP requests to Daemon (/start, /cancel, /permissions)
- Subscribe to SSE stream from Daemon /events endpoint
- Dispatch events to appropriate UI handlers (proposal → renderDiffViewer, tool_call → renderToolCard, etc.)
- Maintain Permission_Gate state (4 toggles: Apply File Edits, Run Terminal Commands, Delete Files, Call External APIs)
- Populate model selector from ModelRouter discovery events
- Support keyboard shortcuts (Ctrl+Shift+A for focus)
- Implement ARIA attributes (role="log", aria-live="polite" for Chat_Thread, aria-expanded for Tool_Call_Cards)
- Use VS Code CSS custom properties (--vscode-*) exclusively for theming

**Key Methods**:
```typescript
class AgentViewPane {
  private chatThread: ChatMessage[];
  private activeSessionId: string | null;
  private permissions: IPermissionState;
  private eventSource: EventSource | null;

  // Initialize view, subscribe to SSE stream
  public initialize(): void;

  // Handle user input submission
  public onUserSubmit(message: string): Promise<void>;

  // Send goal to daemon
  private startSession(goal: string): Promise<void>;

  // Handle SSE events
  private handleProposalEvent(data: IProposalEvent): void;
  private handleToolCallEvent(data: IToolCallEvent): void;
  private handleDebugStartEvent(data: IDebugStartEvent): void;
  private handleStatusEvent(data: IStatusEvent): void;
  private handleBudgetExceededEvent(data: IBudgetExceededEvent): void;

  // Render UI components
  private renderDiffViewer(proposal: IChangeProposal): HTMLElement;
  private renderToolCard(toolCall: IToolCall): HTMLElement;
  private renderDebugCard(debug: IDebugInfo): HTMLElement;

  // User actions
  public onApproveProposal(proposalId: string): void;
  public onRejectProposal(proposalId: string): void;
  public onEditBeforeApply(proposalId: string): void;
  public onTogglePermission(permission: keyof IPermissionState): void;
  public onModelSelected(modelName: string): void;
  public onViewHistory(): void;
}
```

### Chat_Thread Component

**Rendering Strategy**:
- Append-only message log with auto-scroll to bottom
- Message types: User (blue bubble, right-aligned), Agent (gray bubble, left-aligned), System (centered, italic)
- Special cards: Inline_Diff_Viewer, Tool_Call_Card, Debug_Card, Budget_Exceeded_Notice
- Timestamp display for each message (HH:MM:SS format)
- Collapsible sections for long content (error messages >200 chars, tool output >80 chars)

### Inline_Diff_Viewer Component

**Structure**:
```html
<div class="inline-diff-viewer">
  <div class="diff-header">
    <span class="file-path">src/utils/parser.ts</span>
    <span class="diff-stats">+12 -5</span>
  </div>
  <div class="diff-body">
    <div class="diff-line removed">-   const result = parseOld(input);</div>
    <div class="diff-line added">+   const result = parseNew(input);</div>
    <div class="diff-line added">+   return validateResult(result);</div>
  </div>
  <div class="diff-actions">
    <button class="btn-apply">Apply</button>
    <button class="btn-edit">Edit Before Apply</button>
    <button class="btn-reject">Reject</button>
  </div>
</div>
```

**Behavior**:
- Parse SEARCH/REPLACE diff blocks from Change_Proposal
- Highlight added lines (green background), removed lines (red background), unchanged context (gray)
- Count lines added/removed and display in header
- Show target file path as clickable link (opens file in editor)
- Disable action buttons after user decision (show "Applied" or "Rejected" label)
- If auto-apply enabled, show non-blocking notice instead of action buttons (visible for ≥3 seconds)

### Tool_Call_Card Component

**Structure**:
```html
<div class="tool-call-card" aria-expanded="false">
  <div class="card-header">
    <span class="tool-name">read_file</span>
    <span class="tool-summary">Reading src/config.json...</span>
    <span class="execution-time">245ms</span>
    <span class="error-badge" *ngIf="hasError">⚠</span>
  </div>
  <div class="card-body collapsed">
    <div class="tool-input">
      <strong>Input:</strong>
      <pre>{ "path": "src/config.json" }</pre>
    </div>
    <div class="tool-output">
      <strong>Output:</strong>
      <pre>{ ... file content ... }</pre>
    </div>
  </div>
</div>
```

**Behavior**:
- Collapsed by default, showing only tool name, one-line summary (truncated to ≤80 chars), and execution time
- Click header or press Space key to toggle expanded/collapsed state
- Update aria-expanded attribute on state change
- While executing: show spinner icon and elapsed time counter (refreshing every 100ms)
- On completion: replace spinner with final elapsed duration in milliseconds
- On error: show red error badge in header, display full error message in expanded body

### Permission_Gate UI Component

**Structure**:
```html
<div class="permissions-section">
  <h3>Permissions</h3>
  <label>
    <input type="checkbox" checked /> Apply File Edits
  </label>
  <label>
    <input type="checkbox" checked /> Run Terminal Commands
  </label>
  <label>
    <input type="checkbox" checked /> Delete Files
  </label>
  <label>
    <input type="checkbox" checked /> Call External APIs
  </label>
</div>
```

**Behavior**:
- All toggles default to enabled on Agent_Panel initialization and new session start
- When user toggles a permission during active session, immediately send POST /permissions to Daemon
- When permission is disabled, AgentCoordinator halts the corresponding action and emits an approval-required event
- Agent_Panel renders approval card with Approve/Reject buttons specific to the action type:
  - File edit: show Change_Proposal with diff
  - Terminal command: show command string and arguments
  - File deletion: show file path and size
  - External API call: show endpoint URL and request method

### Daemon API Endpoints

**POST /start**
```typescript
Request: {
  goal: string;              // User's goal text or concatenated history + new message
  targetFile?: string;       // Default: 'app.py'
  maxIterations?: number;    // Default: 10
  permissions?: IPermissionState;
}
Response: { success: boolean; sessionId?: string; error?: string; }
```

**POST /cancel**
```typescript
Request: {}
Response: { success: boolean; }
```

**POST /permissions**
```typescript
Request: {
  applyFileEdits: boolean;
  runTerminalCommands: boolean;
  deleteFiles: boolean;
  callExternalAPIs: boolean;
}
Response: { success: boolean; }
```

**GET /events**
```
Response: text/event-stream
Event format: data: {"type": "status", "data": {...}}\n\n
```

## Event Protocol

The Daemon broadcasts Server-Sent Events (SSE) to all connected Agent_Panel clients via the /events endpoint. Each event follows this structure:

```typescript
interface ISSEEvent {
  type: string;
  data: unknown;
}
```

### Event Types

#### `status`
Emitted whenever AgentCoordinator phase or iteration count changes.
```typescript
interface IStatusEvent {
  state: 'idle' | 'planning' | 'coding' | 'reviewing' | 'executing' | 'debugging';
  currentStep?: string;        // e.g., "Writing code (attempt 3)"
  iterationsUsed: number;
  maxIterations: number;
}
```

#### `proposal`
Emitted before applying a Change_Proposal to disk.
```typescript
interface IProposalEvent {
  proposalId: string;          // Unique identifier for this proposal
  targetFilePath: string;
  diffBlock: string;           // SEARCH/REPLACE diff text
  linesAdded: number;
  linesRemoved: number;
  requiresApproval: boolean;   // True if "Apply File Edits" permission is disabled
}
```

#### `tool_call`
Emitted when AgentCoordinator invokes a tool.
```typescript
interface IToolCallEvent {
  toolCallId: string;
  toolName: string;
  inputArgs: Record<string, unknown>;
  output?: string;
  error?: string;
  startTime: number;           // Unix timestamp in ms
  endTime?: number;            // Unix timestamp in ms
  duration?: number;           // Milliseconds
}
```

#### `debug_start`
Emitted when AgentCoordinator enters the Debugger phase.
```typescript
interface IDebugStartEvent {
  errorMessage: string;        // Full error text from test execution
  failingTestName?: string;
  fixStrategy: string;         // Debug analysis and recommended fix
  iteration: number;
}
```

#### `budget_exceeded`
Emitted when iteration count reaches maxIterations without success.
```typescript
interface IBudgetExceededEvent {
  iterationsUsed: number;
  maxIterations: number;
  finalTestOutput: string;
}
```

#### `cancelled`
Emitted when user sends /cancel command.
```typescript
interface ICancelledEvent {
  reason: 'user_requested';
  iterationsCompleted: number;
}
```

#### `finished`
Emitted when AgentCoordinator completes goal successfully or reaches terminal failure.
```typescript
interface IFinishedEvent {
  success: boolean;
  iterationsUsed: number;
  testOutput?: string;
  errorMessage?: string;
}
```

#### `model_unavailable`
Emitted when selected model fails to respond within 10 seconds.
```typescript
interface IModelUnavailableEvent {
  modelName: string;
  provider: string;
  timeoutSeconds: number;
}
```

#### `context_warning`
Emitted when search_workspace returns zero results or times out.
```typescript
interface IContextWarningEvent {
  warningType: 'workspace_empty' | 'workspace_unreadable' | 'search_timeout';
  message: string;
}
```

#### `apply_error`
Emitted when disk write fails for a Change_Proposal.
```typescript
interface IApplyErrorEvent {
  proposalId: string;
  targetFilePath: string;
  errorMessage: string;
}
```

#### `trace`
Emitted for general logging and status updates (legacy compatibility with current implementation).
```typescript
interface ITraceEvent {
  type: 'plan' | 'edit' | 'success' | 'failure' | 'repair';
  title: string;
  description: string;
  details?: string;
}
```

## Data Models

### Agent_Session

Represents a single continuous conversation between user and agent.

```typescript
interface IAgentSession {
  sessionId: string;                    // UUID generated at session start
  goalText: string;                     // Initial goal or refined goal
  startTime: number;                    // Unix timestamp in ms
  endTime?: number;                     // Unix timestamp in ms (set on conclusion)
  status: 'active' | 'completed' | 'failed' | 'cancelled';
  iterationsUsed: number;
  maxIterations: number;
  contextWindow: IContextEntry[];       // Files, messages, planning context
  messageHistory: IChatMessage[];
  permissions: IPermissionState;
  selectedModel: string;
}
```

### Change_Proposal

Represents a proposed code change from the Coder agent.

```typescript
interface IChangeProposal {
  proposalId: string;
  sessionId: string;
  targetFilePath: string;
  diffBlock: string;                    // SEARCH/REPLACE format
  linesAdded: number;
  linesRemoved: number;
  timestamp: number;
  status: 'pending' | 'approved' | 'rejected' | 'applied' | 'error';
  userDecision?: 'approve' | 'reject' | 'edit';
  errorMessage?: string;
}
```

### Tool_Call

Represents a single tool invocation during an Agent_Session.

```typescript
interface IToolCall {
  toolCallId: string;
  sessionId: string;
  toolName: string;
  inputArgs: Record<string, unknown>;
  output?: string;
  error?: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  status: 'executing' | 'completed' | 'failed';
}
```

### Chat_Message

Represents a message in the Chat_Thread.

```typescript
interface IChatMessage {
  messageId: string;
  sessionId: string;
  sender: 'user' | 'agent' | 'system';
  content: string;
  timestamp: number;
  metadata?: {
    proposalId?: string;        // Links message to Change_Proposal
    toolCallId?: string;        // Links message to Tool_Call
    debugInfo?: IDebugInfo;
    commandType?: '/refine' | '/cancel' | '/status';
  };
}
```

### Permission_State

Represents the per-session permission configuration.

```typescript
interface IPermissionState {
  applyFileEdits: boolean;      // Default: true
  runTerminalCommands: boolean; // Default: true
  deleteFiles: boolean;         // Default: true
  callExternalAPIs: boolean;    // Default: true
}
```

### Context_Entry

Represents a single item in the Agent_Session context window.

```typescript
interface IContextEntry {
  entryId: string;
  type: 'file' | 'message' | 'planning' | 'workspace_structure';
  content: string;
  tokenCount: number;
  lastAccessedTime: number;     // For LRU eviction
  metadata?: {
    filePath?: string;
    messageId?: string;
  };
}
```

### Episode_Record

Represents a completed Agent_Session stored in SQLite.

```typescript
interface IEpisodeRecord {
  episodeId: string;
  sessionId: string;
  goalText: string;
  outcome: 'success' | 'failure' | 'cancelled';
  filePathsModified: string[];
  testResultSummary: string;
  iterationCount: number;
  errorMessage?: string;
  timestamp: number;
  duration: number;             // Milliseconds from start to end
}
```

## Integration with Existing Architecture

### packages/agent-core Integration

**Current State**:
- `AgentCoordinator` runs a synchronous pipeline: runPlanner() → runCoder() → runDebugger() loop
- Events emitted via callback functions: onStatusChange, onTraceAdded, onIterationStarted
- No awareness of user approval gates or change proposals

**Required Changes**:
1. **Add proposal event emission**: Before calling `this.toolRuntime.editFileDiff()`, emit a `proposal` event with the diff block and wait for user approval if Permission_Gate requires it
2. **Add tool call event emission**: Wrap all ToolRuntime method calls to emit `tool_call` events with start time, input args, and result/error
3. **Add debug event emission**: When entering Debugger phase, emit `debug_start` event with error message and fix strategy
4. **Add session message handling**: Accept message array parameter in `executeGoal()` to support follow-up messages appending to context
5. **Add /refine command handling**: Accept goal update parameter that discards current planner output and restarts planning
6. **Add context awareness**: Invoke `search_workspace` tool at session start, load file contents when user references files, pass context to ModelRouter system prompt
7. **Add episode recording**: Write episode records to SQLite on session conclusion (success/failure/cancellation)
8. **Add episode history loading**: Query SQLite for 5 most-recent successful episodes at session start and include summaries in system prompt

**New Methods**:
```typescript
class AgentCoordinator {
  // Emit proposal and wait for approval if required
  private async proposeChange(diffBlock: string, targetFile: string): Promise<boolean>;

  // Emit tool call event and execute tool
  private async executeToolWithEvent(toolName: string, args: Record<string, unknown>): Promise<unknown>;

  // Handle follow-up messages
  public async appendMessage(message: string): Promise<void>;

  // Handle goal refinement
  public async refineGoal(newGoal: string): Promise<void>;

  // Load workspace context
  private async loadWorkspaceContext(): Promise<void>;

  // Load episode history
  private async loadEpisodeHistory(): Promise<IEpisodeRecord[]>;

  // Write episode record
  private async saveEpisode(outcome: 'success' | 'failure' | 'cancelled'): Promise<void>;
}
```

### packages/local-llm Integration

**Current State**:
- `ModelRouter` has a single active model (OLLAMA_MODEL constant)
- `generateCompletion()` routes all requests to Ollama with fallback to mock inference
- No model discovery or dynamic selection

**Required Changes**:
1. **Add model discovery**: Scan localhost ports for Ollama (11434), LMStudio (1234), and check for cloud provider API keys (OpenAI, Anthropic)
2. **Add dynamic model selection**: Maintain list of available models with provider metadata, allow selection via `selectActiveModel(modelName)` API
3. **Add cloud model support**: When `agentide.ai.allowCloudModels` setting is enabled, include OpenAI and Anthropic models in discovery list
4. **Add model unavailability detection**: Implement 10-second timeout for generateCompletion() calls, emit model_unavailable event on timeout
5. **Add periodic rediscovery**: Re-scan providers every 30 seconds, emit model_discovered events when new models become available

**New Methods**:
```typescript
class ModelRouter {
  // Discover available models from all providers
  public async discoverModels(): Promise<IModelInfo[]>;

  // Select active model by name
  public async selectActiveModel(modelName: string): Promise<void>;

  // Get list of all discovered models
  public getAvailableModels(): IModelInfo[];

  // Check if cloud models are allowed
  public isCloudEnabled(): boolean;

  // Set timeout for LLM calls
  public setCallTimeout(timeoutMs: number): void;
}

interface IModelInfo {
  modelName: string;
  provider: 'ollama' | 'lmstudio' | 'openai' | 'anthropic';
  endpoint: string;
  isCloud: boolean;
  isAvailable: boolean;
}
```

### packages/context-manager Integration

**Current State**:
- Context_Manager package exists but is not invoked by AgentCoordinator
- No token counting or LRU eviction logic

**Required Changes**:
1. **Add token counting**: Implement tokenization for context entries using tiktoken or similar library
2. **Add LRU eviction**: Track lastAccessedTime for each IContextEntry, evict least-recently-used file contents when utilization exceeds 70%
3. **Preserve core context**: Never evict message history, current planning output, or recently referenced files (within last 2 minutes)
4. **Add utilization monitoring**: Expose `getUtilization()` method that returns current token count / model token limit ratio

**New Methods**:
```typescript
class ContextManager {
  // Add entry to context window
  public addEntry(entry: IContextEntry): void;

  // Remove entry by ID
  public removeEntry(entryId: string): void;

  // Get current utilization as ratio (0.0 to 1.0)
  public getUtilization(modelTokenLimit: number): number;

  // Evict least-recently-used entries until utilization is below threshold
  public evictToThreshold(threshold: number, modelTokenLimit: number): IContextEntry[];

  // Mark entry as accessed (updates lastAccessedTime)
  public touchEntry(entryId: string): void;

  // Get all entries for serialization
  public getEntries(): IContextEntry[];
}
```

### packages/tool-runtime Integration

**Current State**:
- ToolRuntime has methods: editFileDiff(), runTests(), executeTerminalCommand()
- No awareness of Permission_Gate or approval requirements

**Required Changes**:
1. **Add Permission_Gate enforcement**: Check permission state before executing gated actions (file edits, terminal commands, file deletions, API calls)
2. **Add approval callback**: When permission is disabled, invoke approval callback instead of executing action, await user decision
3. **Add read_file tool**: Implement tool for reading file contents (used when user references files)
4. **Add search_workspace tool**: Implement tool for gathering workspace structure, exported symbols (used at session start)

**New Methods**:
```typescript
class ToolRuntime {
  // Check if action is permitted, request approval if needed
  private async checkPermission(action: 'file_edit' | 'terminal' | 'file_delete' | 'api_call'): Promise<boolean>;

  // Read file contents
  public async readFile(filePath: string): Promise<{ success: boolean; content?: string; error?: string }>;

  // Search workspace for structure and symbols
  public async searchWorkspace(rootPath: string): Promise<{ files: string[]; symbols: ISymbolInfo[] }>;

  // Delete file with permission check
  public async deleteFile(filePath: string): Promise<{ success: boolean; error?: string }>;

  // Call external API with permission check
  public async callExternalAPI(url: string, method: string, body?: unknown): Promise<{ success: boolean; response?: unknown; error?: string }>;
}
```

## State Management

### Active Session State

AgentCoordinator maintains the following state for the active Agent_Session:

```typescript
private activeSession: IAgentSession | null = null;
private contextWindow: IContextEntry[] = [];
private pendingProposals: Map<string, IChangeProposal> = new Map();
private toolCallHistory: Map<string, IToolCall> = new Map();
```

**State Lifecycle**:
1. **Session Start**: User submits goal → AgentCoordinator initializes activeSession object with sessionId, goalText, startTime, default permissions
2. **Context Loading**: search_workspace tool gathers workspace structure → results added to contextWindow as IContextEntry[]
3. **Planning**: Planner phase produces plan text → added to contextWindow as 'planning' type entry
4. **Iteration Loop**: Each iteration may produce Change_Proposals (added to pendingProposals), Tool_Calls (added to toolCallHistory), messages (added to messageHistory)
5. **Context Eviction**: When getUtilization() exceeds 70%, Context_Manager evicts file entries (LRU first) but preserves messageHistory and planning entries
6. **Session End**: On success/failure/cancellation → set endTime, status, write episode record to SQLite, clear activeSession

### Context Window Management

Context window consists of:
- **Workspace structure** (file tree, exported symbols): Added at session start, preserved throughout session
- **Planning context** (planner output, current goal): Added after planning phase, preserved throughout session
- **File contents** (from read_file tool): Added when user references files, evictable via LRU when utilization exceeds 70%
- **Message history** (user messages, agent responses): Appended throughout session, never evicted

**Token Counting**:
- Each IContextEntry has tokenCount field computed using tiktoken library
- Context_Manager sums tokenCount across all entries to compute current utilization
- Model token limit retrieved from ModelRouter.getActiveModelConfig().tokenLimit

**Eviction Strategy**:
```typescript
// Pseudocode for eviction logic
while (currentUtilization > 0.70) {
  const fileEntries = contextWindow.filter(e => e.type === 'file');
  const lruEntry = fileEntries.sort((a, b) => a.lastAccessedTime - b.lastAccessedTime)[0];
  if (!lruEntry) break; // No more file entries to evict
  contextWindow.remove(lruEntry);
  currentUtilization = recalculateUtilization();
}
```

### Permission State Management

Permission state is managed in two places:
1. **Agent_Panel**: UI toggles maintain local permission state, sent to Daemon on session start and on toggle change
2. **AgentCoordinator**: Receives permission state from Daemon, passes to ToolRuntime.updatePermissions()

**Permission Update Flow**:
```
User toggles permission in Agent_Panel
  → Agent_Panel sends POST /permissions {applyFileEdits: false, ...}
  → Daemon.handlePermissionsUpdate() receives request
  → Daemon calls AgentCoordinator.updatePermissions(newPermissions)
  → AgentCoordinator calls ToolRuntime.updatePermissions(newPermissions)
  → ToolRuntime stores permissions and checks before each gated action
```

**In-Flight Action Handling**:
- Permission updates apply only to actions started after the update is processed
- Actions already in-flight (e.g., terminal command executing, file write in progress) complete under the prior permission state
- Implementation: Each action stores a snapshot of permissions at invocation time, checks that snapshot instead of current state

### Episode Store Schema

SQLite database: `.workspace/agentide/db/episodes.db`

**Table: episodes**
```sql
CREATE TABLE episodes (
  episode_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  goal_text TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('success', 'failure', 'cancelled')),
  file_paths_modified TEXT,   -- JSON array of file paths
  test_result_summary TEXT,
  iteration_count INTEGER NOT NULL,
  error_message TEXT,
  timestamp INTEGER NOT NULL,  -- Unix timestamp in ms
  duration INTEGER NOT NULL    -- Milliseconds
);

CREATE INDEX idx_episodes_timestamp ON episodes(timestamp DESC);
CREATE INDEX idx_episodes_outcome ON episodes(outcome);
```

**Queries**:
```sql
-- Retrieve 5 most-recent successful episodes
SELECT * FROM episodes 
WHERE outcome = 'success' 
ORDER BY timestamp DESC 
LIMIT 5;

-- Retrieve all episodes for history view
SELECT * FROM episodes 
ORDER BY timestamp DESC;

-- Retrieve full session for replay
SELECT * FROM episodes 
WHERE session_id = ?;
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Message Submission and Forwarding

*For any* valid user message (non-empty, ≤4000 characters), when submitted via the Agent_Panel input field, the message SHALL appear in the Chat_Thread and be forwarded to the Daemon.

**Validates: Requirements 1.2**

### Property 2: Session Context Preservation on Follow-Up

*For any* active Agent_Session and any follow-up message, when the user submits the message, the AgentCoordinator SHALL append it to the session context without resetting the session state (session ID, iteration count, and message history remain unchanged).

**Validates: Requirements 1.4**

### Property 3: Empty Message Validation

*For any* string composed entirely of whitespace characters (including empty string), when submitted via the Agent_Panel input field, the submission SHALL be rejected with a validation hint and nothing SHALL be sent to the Daemon.

**Validates: Requirements 1.5**

### Property 4: Proposal Event Before Disk Write

*For any* Change_Proposal produced by the Coder agent, the AgentCoordinator SHALL emit a `proposal` event before any disk write operation occurs.

**Validates: Requirements 2.1**

### Property 5: Diff Viewer Rendering

*For any* Change_Proposal with added and removed lines, the Inline_Diff_Viewer SHALL render the diff with added lines in green, removed lines in red, and display the target file path plus line counts.

**Validates: Requirements 2.2, 2.3**

### Property 6: Proposal Rejection Logging

*For any* Change_Proposal that is rejected by the user, the AgentCoordinator SHALL record the rejection in the session log with the full proposal text and timestamp, then re-enter the Coder phase.

**Validates: Requirements 2.5**

### Property 7: Auto-Apply Notification

*For any* Change_Proposal when auto-apply is enabled (applyFileEdits permission is true), the AgentCoordinator SHALL apply the proposal immediately and the Agent_Panel SHALL display a non-blocking notice visible for at least 3 seconds with the target file path.

**Validates: Requirements 2.6**

### Property 8: Tool Call Event Lifecycle

*For any* tool invocation by the AgentCoordinator, the Daemon SHALL emit a `tool_call` event containing the tool name, input arguments, and result, and the Agent_Panel SHALL render a Tool_Call_Card at the corresponding position in the Chat_Thread with execution duration displayed.

**Validates: Requirements 3.1, 3.2, 3.6**

### Property 9: Tool Call Card Truncation and Expansion

*For any* Tool_Call_Card with output exceeding 80 characters, the collapsed view SHALL display a truncated summary (≤80 characters) with ellipsis, and the expanded view SHALL display the full input arguments and output.

**Validates: Requirements 3.3, 3.4**

### Property 10: Permission-Gated Action Approval

*For any* action type (file edit, terminal command, file deletion, external API call) when the corresponding permission is disabled, the AgentCoordinator SHALL halt that action and display an approval card with Approve/Reject options before proceeding.

**Validates: Requirements 4.3, 4.4, 4.5, 4.8**

### Property 11: Permission State Synchronization

*For any* permission toggle change during an active session, the Agent_Panel SHALL immediately send the updated permissions object to the Daemon, and the AgentCoordinator SHALL apply the new values to all actions started after the update.

**Validates: Requirements 4.6, 4.7**

### Property 12: Debug Phase Transition

*For any* test execution failure in the Executor phase, the AgentCoordinator SHALL enter the Debugger phase, generate a fix strategy, emit a `debug_start` event, and continue to the next Coder iteration automatically.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 13: Debug Card Rendering with Truncation

*For any* `debug_start` event with an error message exceeding 200 characters, the Agent_Panel SHALL render a debug card with the error message truncated to ≤200 characters with an expand option, plus the full fix strategy text.

**Validates: Requirements 5.4**

### Property 14: Iteration Counter Updates

*For any* iteration completion (success or failure), the Agent_Panel SHALL update the iteration counter in the Chat_Thread header to show "Iteration N of M" where N is the current iteration and M is maxIterations.

**Validates: Requirements 5.5**

### Property 15: Budget Exceeded Event

*For any* Agent_Session where iterationsUsed reaches maxIterations without success, the AgentCoordinator SHALL emit a `budget_exceeded` event.

**Validates: Requirements 5.6**

### Property 16: Context Passed to ModelRouter

*For any* LLM call during an active Agent_Session, the AgentCoordinator SHALL pass the gathered workspace context to the ModelRouter as part of the system prompt.

**Validates: Requirements 6.2**

### Property 17: File Reference Loading

*For any* user message that references a specific file by name, the AgentCoordinator SHALL invoke the `read_file` tool for that file and append its full content to the active context window.

**Validates: Requirements 6.3**

### Property 18: Context Window Eviction

*For any* active Agent_Session where context window utilization exceeds 70% of the model's token limit, the AgentCoordinator SHALL invoke the Context_Manager to evict file contents one at a time (least-recently-used first).

**Validates: Requirements 6.5**

### Property 19: Session History Replay

*For any* past Agent_Session selected from the history view, the Agent_Panel SHALL display the full Chat_Thread in read-only mode with all Change_Proposals, Tool_Call_Cards, and messages in their original order.

**Validates: Requirements 7.5**

### Property 20: Goal Refinement

*For any* `/refine` command with 1–2000 characters of text during an active session, the AgentCoordinator SHALL update the goal text, discard the current Planner output, restart planning with the updated goal, and the Agent_Panel SHALL render a "Goal updated" system message showing old and new goals.

**Validates: Requirements 8.1, 8.4**

### Property 21: Refine Command Validation

*For any* `/refine` command with empty text or exceeding 2000 characters, the Agent_Panel SHALL display a validation error in the Chat_Thread and SHALL NOT update the goal.

**Validates: Requirements 8.2**

### Property 22: Status Command Response

*For any* `/status` command during an active session, the Agent_Panel SHALL render a status card showing the current phase (Planning, Coding, Reviewing, Executing, or Debugging), iterations used, and elapsed wall-clock time formatted as HH:MM:SS.

**Validates: Requirements 8.7**

### Property 23: Model Selection Application

*For any* model selection from the model selector, the AgentCoordinator SHALL use that model for all LLM calls initiated after the selection, and any in-flight call SHALL complete with the previously selected model.

**Validates: Requirements 9.3**

### Property 24: Cloud Model Visibility

*For any* state of the `agentide.ai.allowCloudModels` setting, when enabled the Agent_Panel SHALL include cloud model options (OpenAI, Anthropic) in the model selector, and when disabled SHALL exclude them.

**Validates: Requirements 9.5**

### Property 25: Keyboard Accessibility for Proposals

*For any* displayed Change_Proposal, the "Apply" and "Reject" buttons SHALL be reachable via keyboard Tab navigation and activatable via Enter key, and keyboard focus SHALL return to the input field after action completion.

**Validates: Requirements 10.2**

### Property 26: Tool Card Keyboard Toggle

*For any* Tool_Call_Card that receives keyboard focus, pressing the Space key SHALL toggle its expanded/collapsed state and update the `aria-expanded` attribute accordingly (true when expanded, false when collapsed).

**Validates: Requirements 10.4**

## Error Handling

### Error Categories

#### 1. Network Errors

**Scenario**: Agent_Panel cannot reach Daemon on localhost:49000

**Handling**:
- Display "Cannot connect to Agent Daemon" error banner in Agent_Panel
- Show "Retry" button that attempts reconnection
- Log error to VS Code Output channel: "AgentIDE"
- Disable goal input field until connection is restored

**Recovery**: Retry connection every 5 seconds automatically, restore normal state when connection succeeds

#### 2. Model Unavailability

**Scenario**: Selected LLM model fails to respond within 10 seconds

**Handling**:
- AgentCoordinator cancels in-flight LLM call
- Emit `model_unavailable` event with model name and provider
- Agent_Panel displays modal prompt: "Model '{modelName}' is unavailable. Select an alternative model to continue."
- Session pauses until user selects new model

**Recovery**: User selects alternative model → session resumes from paused state with new model

#### 3. Disk Write Failures

**Scenario**: Change_Proposal application fails (e.g., file locked, permissions error)

**Handling**:
- AgentCoordinator emits `apply_error` event with proposalId and error message
- Agent_Panel displays error inline in Inline_Diff_Viewer: "Failed to apply change: {errorMessage}"
- Apply and Reject buttons remain active
- User can retry Apply or click Reject to discard

**Recovery**: User clicks Retry → AgentCoordinator attempts disk write again, or clicks Reject → proceed with rejection flow

#### 4. Context Loading Failures

**Scenario**: `search_workspace` tool times out (exceeds 30 seconds) or returns zero results

**Handling**:
- AgentCoordinator proceeds to Planner phase with partial or empty context
- Emit `context_warning` event with warningType: 'search_timeout' | 'workspace_empty' | 'workspace_unreadable'
- Agent_Panel displays warning banner:
  - 'search_timeout': "Workspace search timed out. Context-aware code generation may be limited."
  - 'workspace_empty': "Workspace appears empty. Context-aware code generation may be limited."
  - 'workspace_unreadable': "Workspace is unreadable. Context-aware code generation may be limited."

**Recovery**: Session continues with degraded context awareness, user can manually reference files via chat messages

#### 5. File Read Failures

**Scenario**: User references a file that does not exist or is unreadable

**Handling**:
- AgentCoordinator invokes `read_file` tool, receives error result
- Omit file from context window
- Agent_Panel displays inline warning in Chat_Thread: "Unable to read file '{filePath}': {errorMessage}"

**Recovery**: Session continues without that file's content, user can correct file path or skip

#### 6. Episode Store Write Failures

**Scenario**: SQLite write fails when saving episode record

**Handling**:
- AgentCoordinator logs error to console: "Failed to save episode record: {errorMessage}"
- Session continues normally (user is not interrupted)
- Episode history view will not include the failed session

**Recovery**: No user-facing recovery needed, session proceeds as normal

#### 7. Terminal Command Execution Errors

**Scenario**: Terminal command exits with non-zero status or throws exception

**Handling**:
- ToolRuntime captures exit code, stdout, stderr
- Return result to AgentCoordinator with success: false
- AgentCoordinator includes error in next Debugger phase context
- Agent_Panel displays Tool_Call_Card with error badge and full stderr in expanded view

**Recovery**: Debugger phase analyzes error and generates fix strategy for next iteration

#### 8. Budget Exceeded

**Scenario**: AgentCoordinator reaches maxIterations without success

**Handling**:
- Emit `budget_exceeded` event with final test output
- Agent_Panel displays budget-exceeded notice: "Maximum iteration limit reached ({maxIterations} iterations). Refine your goal or increase the iteration budget."
- Display final test output in collapsible section
- Prompt user to refine goal via /refine command
- AgentCoordinator halts loop and writes failure episode record

**Recovery**: User sends `/refine <new goal>` → session restarts with updated goal and reset iteration count

### Error Logging

All errors are logged to two destinations:
1. **VS Code Output Channel** ("AgentIDE"): For developer debugging and troubleshooting
2. **SQLite Episode Store**: Episode records with outcome='failure' include errorMessage field

Log entry format:
```
[TIMESTAMP] [LEVEL] [COMPONENT] Message
Example: [2024-01-15T10:30:45.123Z] [ERROR] [ModelRouter] Model 'qwen3.6:latest' timed out after 10000ms
```

Log levels:
- ERROR: System errors requiring user intervention (model unavailable, network failure)
- WARN: Degraded functionality but system continues (context loading timeout, file read failure)
- INFO: Normal operation events (session start, iteration complete)
- DEBUG: Detailed diagnostic information (tool call arguments, LLM prompts)

## Testing Strategy

This feature requires a dual testing approach combining unit tests for specific scenarios and property-based tests for universal behaviors.

### Unit Tests

Unit tests focus on specific examples, edge cases, error conditions, and integration points:

**Agent_Panel Component Tests**:
- Input field renders with correct label and maxLength attribute
- Input field remains enabled during active session
- Permission toggles default to enabled state on initialization
- Model selector is populated on initialization
- Keyboard shortcut Ctrl+Shift+A focuses input field with correct styling
- Chat_Thread container has correct ARIA attributes (role="log", aria-live="polite")
- High-contrast theme support verified (no hardcoded color values in stylesheets)

**Daemon API Tests**:
- POST /start with valid goal returns success response and starts session
- POST /cancel aborts active session and emits cancelled event
- POST /permissions updates coordinator permissions
- GET /events establishes SSE connection and streams events
- Connection failure handling and retry logic

**AgentCoordinator Tests**:
- Session start with search_workspace timeout (30 seconds) proceeds with partial context
- read_file failure for referenced file emits warning and omits file from context
- Budget exceeded at maxIterations emits budget_exceeded event
- /refine with empty text displays validation error
- /refine without active session displays "No active session to refine"
- /cancel without active session displays "No active session to cancel"
- /status without active session displays "No active session"
- Episode store write failure logs error and continues session
- Model timeout (10 seconds) emits model_unavailable event

**ModelRouter Tests**:
- Model selector initialization with discovered models
- Model unavailability handling with periodic retry
- Cloud model visibility based on agentide.ai.allowCloudModels setting

**Integration Tests**:
- VS Code diff editor integration for "Edit Before Apply" action
- Pseudoterminal integration for terminal command execution
- SQLite episode store writes (success and failure records)
- SQLite episode store queries (5 most-recent successful episodes)

### Property-Based Tests

Property-based tests verify universal behaviors across many generated inputs. Each property test SHALL run a minimum of 100 iterations with randomized inputs.

**Test Library**: Use `fast-check` (JavaScript/TypeScript property-based testing library)

**Property Test Tagging**: Each property test includes a comment referencing the design property:
```typescript
// Feature: interactive-ai-code-agent, Property 1: Message Submission and Forwarding
it('should forward all valid messages to daemon', () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 4000 }),
      (message) => {
        // Test that message appears in Chat_Thread and is forwarded to Daemon
      }
    ),
    { numRuns: 100 }
  );
});
```

**Property Test Coverage**:

1. **Property 1: Message Submission and Forwarding**
   - Generator: non-empty strings ≤4000 characters
   - Assertion: message appears in Chat_Thread AND forwarded to Daemon

2. **Property 2: Session Context Preservation on Follow-Up**
   - Generator: active session + follow-up message
   - Assertion: session ID unchanged, iteration count unchanged, message history grows

3. **Property 3: Empty Message Validation**
   - Generator: whitespace-only strings (empty, spaces, tabs, newlines)
   - Assertion: submission rejected, validation hint displayed, nothing sent to Daemon

4. **Property 4: Proposal Event Before Disk Write**
   - Generator: random Change_Proposals
   - Assertion: proposal event timestamp < disk write timestamp

5. **Property 5: Diff Viewer Rendering**
   - Generator: Change_Proposals with varying added/removed line counts
   - Assertion: rendered HTML contains green added lines, red removed lines, file path, line counts

6. **Property 6: Proposal Rejection Logging**
   - Generator: random Change_Proposals
   - Assertion: rejection logged with full proposal text and timestamp, Coder phase re-entered

7. **Property 7: Auto-Apply Notification**
   - Generator: random Change_Proposals with auto-apply enabled
   - Assertion: proposal applied immediately, notice displayed ≥3 seconds with file path

8. **Property 8: Tool Call Event Lifecycle**
   - Generator: various tool invocations with random arguments
   - Assertion: tool_call event emitted, Tool_Call_Card rendered with duration

9. **Property 9: Tool Call Card Truncation and Expansion**
   - Generator: tool outputs with varying lengths (>80 chars and <80 chars)
   - Assertion: collapsed view truncated to ≤80 chars with ellipsis, expanded view shows full content

10. **Property 10: Permission-Gated Action Approval**
    - Generator: various actions with corresponding permission disabled
    - Assertion: action halted, approval card displayed with Approve/Reject options

11. **Property 11: Permission State Synchronization**
    - Generator: random permission toggle changes during active session
    - Assertion: permissions command sent immediately, new actions use new permissions, in-flight actions use old permissions

12. **Property 12: Debug Phase Transition**
    - Generator: random test failure scenarios
    - Assertion: Debugger phase entered, fix strategy generated, debug_start event emitted, Coder iteration started

13. **Property 13: Debug Card Rendering with Truncation**
    - Generator: debug events with error messages of varying lengths
    - Assertion: error message truncated to ≤200 chars with expand option, full fix strategy displayed

14. **Property 14: Iteration Counter Updates**
    - Generator: multiple iterations with success/failure outcomes
    - Assertion: counter displays "Iteration N of M" correctly after each iteration

15. **Property 15: Budget Exceeded Event**
    - Generator: sessions running to maxIterations without success
    - Assertion: budget_exceeded event emitted when iteration count reaches limit

16. **Property 16: Context Passed to ModelRouter**
    - Generator: sessions with varying workspace context sizes
    - Assertion: all LLM calls include context in system prompt

17. **Property 17: File Reference Loading**
    - Generator: messages with random file references
    - Assertion: read_file tool invoked, file content added to context window

18. **Property 18: Context Window Eviction**
    - Generator: sessions where files are added until utilization exceeds 70%
    - Assertion: Context_Manager evicts LRU file entries until utilization drops below 70%

19. **Property 19: Session History Replay**
    - Generator: historical sessions with various content (proposals, tool calls, messages)
    - Assertion: full Chat_Thread displayed in correct order in read-only mode

20. **Property 20: Goal Refinement**
    - Generator: /refine commands with 1–2000 character text
    - Assertion: goal updated, planner output discarded, planning restarted, system message displayed with old/new goals

21. **Property 21: Refine Command Validation**
    - Generator: /refine commands with invalid lengths (empty or >2000 chars)
    - Assertion: validation error displayed, goal unchanged

22. **Property 22: Status Command Response**
    - Generator: /status commands sent during various phases (Planning, Coding, Executing, Debugging)
    - Assertion: status card shows correct phase, iterations used, elapsed time in HH:MM:SS format

23. **Property 23: Model Selection Application**
    - Generator: model selections during various session states (idle, active, in-flight LLM call)
    - Assertion: new calls use new model, in-flight calls use old model

24. **Property 24: Cloud Model Visibility**
    - Generator: toggle agentide.ai.allowCloudModels setting true/false
    - Assertion: cloud models appear when enabled, excluded when disabled

25. **Property 25: Keyboard Accessibility for Proposals**
    - Generator: random Change_Proposals
    - Assertion: Tab navigation reaches buttons, Enter activates, focus returns to input field

26. **Property 26: Tool Card Keyboard Toggle**
    - Generator: random Tool_Call_Cards
    - Assertion: focus + Space toggles expanded/collapsed, aria-expanded updates correctly

### Test Execution

**Unit Tests**: Run via Jest or Mocha with VS Code test runner
- Target: 80%+ code coverage for Agent_Panel, Daemon, AgentCoordinator components
- Execution time: <2 minutes for full unit test suite

**Property-Based Tests**: Run via fast-check with 100 iterations per property
- Target: All 26 properties pass consistently
- Execution time: ~5 minutes for full property test suite (26 properties × 100 iterations)

**Integration Tests**: Run via VS Code extension test harness
- Target: All integration points verified (diff editor, pseudoterminal, SQLite)
- Execution time: ~3 minutes for full integration test suite

**Total Test Execution Time**: ~10 minutes for complete test suite

### Test Data Generators

Use fast-check generators for property-based testing:

```typescript
// Valid user messages (non-empty, ≤4000 chars)
const validMessageGen = fc.string({ minLength: 1, maxLength: 4000 });

// Whitespace-only strings
const whitespaceGen = fc.oneof(
  fc.constant(''),
  fc.stringOf(fc.constantFrom(' ', '\t', '\n', '\r')),
);

// Change Proposals with random diff blocks
const changeProposalGen = fc.record({
  proposalId: fc.uuid(),
  targetFilePath: fc.constant('src/test.ts'),
  diffBlock: fc.string({ minLength: 10, maxLength: 500 }),
  linesAdded: fc.integer({ min: 0, max: 50 }),
  linesRemoved: fc.integer({ min: 0, max: 50 }),
});

// Tool calls with random arguments
const toolCallGen = fc.record({
  toolCallId: fc.uuid(),
  toolName: fc.constantFrom('read_file', 'edit_file_diff', 'run_tests', 'search_workspace'),
  inputArgs: fc.object(),
  output: fc.option(fc.string({ maxLength: 1000 })),
  error: fc.option(fc.string({ maxLength: 500 })),
});

// Permission states
const permissionStateGen = fc.record({
  applyFileEdits: fc.boolean(),
  runTerminalCommands: fc.boolean(),
  deleteFiles: fc.boolean(),
  callExternalAPIs: fc.boolean(),
});
```

## Implementation Phases

### Phase 1: Event Protocol and Daemon Extensions

**Deliverables**:
- Extend Daemon with new event types (proposal, tool_call, debug_start, budget_exceeded, model_unavailable, context_warning, apply_error)
- Add POST /permissions endpoint to Daemon
- Update AgentCoordinator to emit events at decision points
- Add approval callback mechanism to ToolRuntime

**Estimated Effort**: 3-5 days

### Phase 2: Agent_Panel UI Components

**Deliverables**:
- Create AgentViewPane webview container
- Implement Chat_Thread component with message rendering
- Implement Inline_Diff_Viewer component with Apply/Reject/Edit actions
- Implement Tool_Call_Card component with expand/collapse
- Implement Permission_Gate toggle section
- Implement model selector UI

**Estimated Effort**: 5-7 days

### Phase 3: Context Management and Episode Storage

**Deliverables**:
- Implement Context_Manager with token counting and LRU eviction
- Add search_workspace tool to ToolRuntime
- Add read_file tool to ToolRuntime
- Create SQLite episode store schema
- Implement episode write and query methods in AgentCoordinator

**Estimated Effort**: 3-4 days

### Phase 4: Model Discovery and Selection

**Deliverables**:
- Extend ModelRouter with model discovery (Ollama, LMStudio, OpenAI, Anthropic)
- Implement dynamic model selection API
- Add periodic rediscovery (every 30 seconds)
- Implement model timeout detection (10 seconds)
- Add cloud model support gated by agentide.ai.allowCloudModels setting

**Estimated Effort**: 2-3 days

### Phase 5: Slash Commands and Session Control

**Deliverables**:
- Implement /refine command parsing and goal update logic
- Implement /cancel command with iteration abort
- Implement /status command with phase and timing display
- Add session history view UI
- Implement session replay from episode store

**Estimated Effort**: 2-3 days

### Phase 6: Accessibility and Keyboard Navigation

**Deliverables**:
- Add Ctrl+Shift+A keyboard shortcut for input focus
- Implement Tab navigation for proposal buttons and tool cards
- Add ARIA attributes (role="log", aria-live="polite", aria-expanded)
- Verify high-contrast theme support (VS Code CSS custom properties only)

**Estimated Effort**: 1-2 days

### Phase 7: Testing and Polish

**Deliverables**:
- Write unit tests for Agent_Panel, Daemon, AgentCoordinator components
- Write property-based tests for all 26 correctness properties (100 iterations each)
- Write integration tests for VS Code diff editor, pseudoterminal, SQLite
- Performance testing (verify <500ms UI response time for events)
- Bug fixes and polish

**Estimated Effort**: 5-7 days

**Total Estimated Effort**: 21-31 days (4-6 weeks)

## Security Considerations

### 1. Local-First Operation

- All LLM inference occurs on localhost (Ollama, LMStudio) or via explicitly enabled cloud providers
- No code or workspace data is transmitted to external services unless cloud models are enabled
- Cloud model usage requires explicit opt-in via agentide.ai.allowCloudModels setting

### 2. Permission Gates

- All destructive operations (file edits, terminal commands, file deletions, API calls) are gated by Permission_Gate
- User can disable any permission to require manual approval for corresponding actions
- Default: all permissions enabled (trust-by-default for local autonomous operation)

### 3. Terminal Command Execution

- Terminal commands execute in workspace directory with sandboxed environment variables
- Commands run with user's current OS permissions (no privilege escalation)
- Terminal output streamed to Pseudoterminal for user visibility

### 4. SQLite Episode Store

- Episode records stored in workspace-local database (.workspace/agentide/db/episodes.db)
- No sensitive data (API keys, passwords) should be stored in episode records
- Episode queries use parameterized SQL to prevent injection attacks

### 5. SSE Event Stream

- SSE endpoint (/events) listens only on localhost:49000 (not exposed to network)
- No authentication required (localhost-only access)
- CORS headers allow any origin (localhost restriction provides security boundary)

### 6. File System Access

- All file operations restricted to workspace directory
- No access to files outside workspace root
- File paths validated to prevent directory traversal attacks (e.g., ../../etc/passwd)

## Performance Requirements

### Response Time Targets

- **UI Responsiveness**: Agent_Panel UI updates SHALL appear within 500ms of receiving SSE event
- **Message Submission**: User message SHALL be forwarded to Daemon within 100ms of submission
- **Event Streaming**: SSE events SHALL be delivered to Agent_Panel within 50ms of emission by Daemon
- **Context Window Eviction**: LRU eviction SHALL complete within 200ms when triggered

### Resource Utilization Targets

- **Memory**: Agent_Panel webview SHALL use ≤100 MB RAM for typical session (≤50 messages, ≤10 proposals, ≤20 tool calls)
- **CPU**: Event processing SHALL use ≤5% CPU on average during active session
- **Disk**: SQLite episode store SHALL use ≤10 MB storage per 100 episodes

### Scalability Targets

- **Concurrent Sessions**: Support 1 active session per workspace (multiple workspaces can have separate sessions)
- **Message History**: Chat_Thread SHALL render smoothly with ≤500 messages without pagination
- **Episode History**: History view SHALL load within 2 seconds for ≤1000 stored episodes

## Backward Compatibility

### Migration from Current Architecture

The current AgentIDE architecture runs a silent Planner → Coder → Reviewer → Executor → Debugger loop with minimal user interaction. This design maintains backward compatibility while introducing new interactive features:

**Preserved Behaviors**:
- AgentCoordinator.executeGoal() entry point remains unchanged (signature compatible)
- Event callback functions (onStatusChange, onTraceAdded, onIterationStarted) continue to work
- Terminal command execution via Daemon and Pseudoterminal integration unchanged
- ToolRuntime methods (editFileDiff, runTests) maintain existing signatures

**Breaking Changes**:
None. All new features are additive and opt-in via Permission_Gate toggles.

**Migration Path**:
1. Existing users continue to use current implementation (no changes required)
2. New Agent_Panel UI appears in sidebar when feature is enabled
3. Users can enable interactive mode by opening Agent_Panel and submitting goals
4. Users can revert to autonomous mode by enabling all Permission_Gate toggles (auto-apply for all actions)

### Deprecated Features

None. All existing functionality remains available.

## Open Questions and Future Enhancements

### Open Questions

1. **Multi-File Editing**: Current design assumes targetFile parameter specifies a single file. Should we support Change_Proposals that modify multiple files in a single proposal?
   - **Recommendation**: Start with single-file proposals, add multi-file support in future iteration if needed

2. **Proposal Conflict Resolution**: If user manually edits a file while a Change_Proposal is pending, should the proposal be automatically rejected?
   - **Recommendation**: Detect file modification, display warning, allow user to decide (Re-generate, Apply Anyway, Reject)

3. **Context Window Token Counting**: Which tokenization library should be used? tiktoken (OpenAI), sentencepiece (local), or provider-specific tokenizers?
   - **Recommendation**: Use tiktoken for consistency, apply approximation factor for non-OpenAI models

4. **Episode Store Retention**: Should old episodes be automatically deleted after N days or M episodes?
   - **Recommendation**: No automatic deletion, provide manual "Clear History" button in history view

### Future Enhancements

1. **Voice Input**: Add speech-to-text capability for hands-free goal submission
2. **Visual Diff Editor**: Enhance Inline_Diff_Viewer with side-by-side diff view option
3. **Multi-Agent Collaboration**: Support multiple specialized agents (Planner, Coder, Reviewer) as separate chat participants
4. **Code Explanation**: Add "Explain" button on Change_Proposals that generates natural language explanation of changes
5. **Approval Presets**: Allow users to save and load Permission_Gate configurations as presets (e.g., "Fully Autonomous", "Approval Required", "Code Review Mode")
6. **Session Export**: Export full Chat_Thread as markdown or HTML for sharing/documentation
7. **Undo/Redo**: Support undo for applied Change_Proposals with automatic diff reversal
8. **Branch Integration**: Auto-create git branches for each session, auto-commit applied proposals
9. **Test-Driven Mode**: Invert workflow to write tests first, then generate code to pass tests
10. **Collaborative Sessions**: Support multiple developers viewing/interacting with same Agent_Session

## Appendix A: Example Workflows

### Workflow 1: Simple Feature Addition

1. User opens Agent_Panel in sidebar
2. User types goal: "Add a function to calculate the factorial of a number"
3. User presses Enter → goal submitted to Daemon
4. Agent_Panel displays "Planning..." status
5. AgentCoordinator runs Planner phase → generates plan
6. Agent_Panel displays "Coding..." status
7. AgentCoordinator runs Coder phase → generates Change_Proposal
8. Agent_Panel receives `proposal` event → renders Inline_Diff_Viewer with diff
9. User reviews diff → clicks "Apply"
10. AgentCoordinator applies diff to disk → writes code to app.py
11. Agent_Panel displays "Executing..." status
12. AgentCoordinator runs tests → tests pass
13. Agent_Panel displays "✅ Task Complete!" with test output
14. AgentCoordinator writes success episode record to SQLite
15. Session ends, input field returns to idle state

### Workflow 2: Iterative Debugging

1. User submits goal: "Implement a binary search function"
2. AgentCoordinator cycles through Planner → Coder → Executor phases
3. Test fails with IndexError
4. AgentCoordinator enters Debugger phase
5. Agent_Panel receives `debug_start` event → displays debug card with error and fix strategy
6. AgentCoordinator re-enters Coder phase automatically with debug context
7. Generates new Change_Proposal with fix
8. Agent_Panel displays diff → user clicks "Apply"
9. AgentCoordinator applies and tests → tests pass
10. Session completes successfully

### Workflow 3: Goal Refinement Mid-Session

1. User submits goal: "Add authentication to the API"
2. AgentCoordinator starts planning
3. User realizes they want OAuth specifically
4. User sends: "/refine Add OAuth2 authentication to the API with Google provider"
5. Agent_Panel displays "Goal updated" system message showing old and new goals
6. AgentCoordinator discards current planner output, restarts planning with refined goal
7. Session continues with updated goal context

### Workflow 4: Permission-Gated Approval

1. User disables "Run Terminal Commands" permission toggle
2. User submits goal: "Install pytest and add unit tests"
3. AgentCoordinator reaches point where it needs to run `pip install pytest`
4. AgentCoordinator emits terminal command approval event
5. Agent_Panel displays approval card: "Run command: pip install pytest with args: []"
6. User reviews command → clicks "Approve"
7. AgentCoordinator executes command → continues with test generation

### Workflow 5: Model Unavailability Recovery

1. User submits goal, session starts with model "qwen3.6:latest"
2. Mid-session, Ollama service crashes
3. AgentCoordinator attempts LLM call → times out after 10 seconds
4. AgentCoordinator emits `model_unavailable` event
5. Agent_Panel displays modal: "Model 'qwen3.6:latest' is unavailable. Select an alternative model to continue."
6. Agent_Panel shows model selector with available models
7. User selects "mistral:latest"
8. Session resumes automatically with new model

## Appendix B: Message Flow Diagrams

### Message Submission Flow

```mermaid
sequenceDiagram
    participant User
    participant AgentPanel as Agent_Panel
    participant Daemon
    participant Coordinator as AgentCoordinator

    User->>AgentPanel: Types message and presses Enter
    AgentPanel->>AgentPanel: Validate input (non-empty, ≤4000 chars)
    AgentPanel->>AgentPanel: Append message to Chat_Thread
    AgentPanel->>Daemon: POST /start {goal: message}
    Daemon->>Coordinator: executeGoal(goal)
    Coordinator->>Daemon: emit 'status' event
    Daemon->>AgentPanel: SSE: status
    AgentPanel->>AgentPanel: Update status display
```

### Change Proposal Flow

```mermaid
sequenceDiagram
    participant Coordinator as AgentCoordinator
    participant Daemon
    participant AgentPanel as Agent_Panel
    participant User

    Coordinator->>Coordinator: Coder phase generates diff
    Coordinator->>Daemon: emit 'proposal' event
    Daemon->>AgentPanel: SSE: proposal
    AgentPanel->>AgentPanel: Render Inline_Diff_Viewer
    AgentPanel->>User: Display diff with Apply/Reject buttons
    User->>AgentPanel: Clicks "Apply"
    AgentPanel->>Daemon: POST /approve {proposalId}
    Daemon->>Coordinator: Apply proposal to disk
    Coordinator->>Daemon: emit 'status' event (Executing)
    Daemon->>AgentPanel: SSE: status
```

### Tool Call Flow

```mermaid
sequenceDiagram
    participant Coordinator as AgentCoordinator
    participant ToolRuntime
    participant Daemon
    participant AgentPanel as Agent_Panel

    Coordinator->>ToolRuntime: read_file(path)
    ToolRuntime->>Daemon: emit 'tool_call' event (executing)
    Daemon->>AgentPanel: SSE: tool_call
    AgentPanel->>AgentPanel: Render Tool_Call_Card with spinner
    ToolRuntime->>ToolRuntime: Execute file read
    ToolRuntime->>Coordinator: Return file content
    Coordinator->>Daemon: emit 'tool_call' event (completed)
    Daemon->>AgentPanel: SSE: tool_call
    AgentPanel->>AgentPanel: Update Tool_Call_Card with result and duration
```

## Appendix C: Data Flow Architecture

### Context Window Data Flow

```
Session Start
  ↓
search_workspace tool → IContextEntry[] (type: 'workspace_structure')
  ↓
Add to contextWindow
  ↓
User references file → read_file tool → IContextEntry (type: 'file')
  ↓
Add to contextWindow
  ↓
Context_Manager.getUtilization() > 0.70?
  ↓ YES
Context_Manager.evictToThreshold(0.70)
  ↓
Remove LRU file entries
  ↓
Continue with reduced contextWindow
```

### Episode Storage Data Flow

```
Session Conclusion (success/failure/cancelled)
  ↓
AgentCoordinator creates IEpisodeRecord
  {
    episodeId, sessionId, goalText,
    outcome, filePathsModified,
    testResultSummary, iterationCount,
    errorMessage, timestamp, duration
  }
  ↓
Write to SQLite episodes table
  ↓
Episode available for:
  - History view (all episodes)
  - Session start context (5 most-recent successful)
```

### Permission State Data Flow

```
Agent_Panel initialization
  ↓
All permissions default to TRUE
  ↓
User toggles permission
  ↓
Agent_Panel sends POST /permissions
  ↓
Daemon.handlePermissionsUpdate()
  ↓
AgentCoordinator.updatePermissions()
  ↓
ToolRuntime.updatePermissions()
  ↓
ToolRuntime checks permission before each gated action
  ↓
If disabled: emit approval request event
  ↓
If enabled: execute action immediately
```

