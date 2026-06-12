# Implementation Plan: Interactive AI Code Agent

## Overview

This implementation transforms AgentIDE's autonomous agent from a silent background loop into a fully interactive, conversational code-generation experience. The implementation is organized into 7 phases, covering event protocol extensions, UI components, context management, model discovery, session control, accessibility, and comprehensive testing with 26 property-based tests.

The design uses **TypeScript** for all code, and all implementation tasks will follow TypeScript conventions and patterns established in the existing codebase.

## Tasks

### Phase 1: Event Protocol and Daemon Extensions

- [ ] 1.1 Extend Daemon with new SSE event types
  - Add event type definitions for: `proposal`, `tool_call`, `debug_start`, `budget_exceeded`, `model_unavailable`, `context_warning`, `apply_error`
  - Implement event emission infrastructure in `packages/agent-core/src/daemon.ts`
  - Create TypeScript interfaces for all event payloads (IProposalEvent, IToolCallEvent, etc.)
  - _Requirements: 2.1, 3.1, 5.3, 5.6, 9.6, 6.6, 2.4_

- [ ]* 1.2 Write property test for event protocol
  - **Property 4: Proposal Event Before Disk Write**
  - **Validates: Requirements 2.1**

- [x] 1.3 Add POST /permissions endpoint to Daemon
  - Implement endpoint handler accepting IPermissionState payload
  - Forward permissions to AgentCoordinator
  - Return success/error response
  - _Requirements: 4.6_

- [ ]* 1.4 Write property test for permission synchronization
  - **Property 11: Permission State Synchronization**
  - **Validates: Requirements 4.6, 4.7**

- [ ] 1.5 Update AgentCoordinator to emit events at decision points
  - Add `proposeChange()` method that emits `proposal` event before disk writes
  - Add `executeToolWithEvent()` wrapper that emits `tool_call` events
  - Add debug phase emission for `debug_start` events
  - Add budget checking with `budget_exceeded` event emission
  - _Requirements: 2.1, 3.1, 5.3, 5.6_

- [ ]* 1.6 Write property tests for AgentCoordinator events
  - **Property 8: Tool Call Event Lifecycle**
  - **Property 12: Debug Phase Transition**
  - **Property 15: Budget Exceeded Event**
  - **Validates: Requirements 3.1, 3.2, 3.6, 5.1, 5.2, 5.3, 5.6**

- [ ] 1.7 Add approval callback mechanism to ToolRuntime
  - Implement `checkPermission()` method for gated actions
  - Add approval request/response flow for file edits, terminal commands, deletions, API calls
  - Integrate with Permission_Gate state
  - _Requirements: 4.3, 4.4, 4.5, 4.8_

- [ ]* 1.8 Write property test for permission-gated actions
  - **Property 10: Permission-Gated Action Approval**
  - **Validates: Requirements 4.3, 4.4, 4.5, 4.8**

- [ ] 1.9 Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

### Phase 2: Agent_Panel UI Components

- [ ] 2.1 Create AgentViewPane webview container
  - Create new file `packages/vscode-extension/src/views/AgentViewPane.ts`
  - Implement class extending VS Code TreeView or WebviewView
  - Set up SSE connection to Daemon /events endpoint
  - Implement event dispatcher routing events to UI handlers
  - _Requirements: 1.1, 1.2_

- [ ]* 2.2 Write property test for message submission
  - **Property 1: Message Submission and Forwarding**
  - **Validates: Requirements 1.2**

- [ ] 2.3 Implement Chat_Thread component with message rendering
  - Create message bubble components (User, Agent, System)
  - Implement auto-scroll to bottom on new messages
  - Add timestamp display (HH:MM:SS format)
  - Implement append-only message log
  - _Requirements: 1.2, 1.3_

- [ ] 2.4 Implement persistent text-input field
  - Add input field at bottom of Chat_Thread with 4000 character limit
  - Implement Enter key and Send button submission
  - Add input validation (reject empty/whitespace-only)
  - Display validation hints below input field
  - _Requirements: 1.1, 1.5, 1.6_

- [ ]* 2.5 Write property tests for input validation
  - **Property 3: Empty Message Validation**
  - **Validates: Requirements 1.5**

- [ ] 2.6 Implement Inline_Diff_Viewer component
  - Parse SEARCH/REPLACE diff blocks
  - Render added lines (green), removed lines (red), context (gray)
  - Display file path, line counts (+X -Y)
  - Add Apply, Reject, Edit Before Apply buttons
  - Handle button disable after decision
  - _Requirements: 2.2, 2.3, 2.7, 2.8_

- [ ]* 2.7 Write property tests for diff viewer
  - **Property 5: Diff Viewer Rendering**
  - **Property 6: Proposal Rejection Logging**
  - **Property 7: Auto-Apply Notification**
  - **Validates: Requirements 2.2, 2.3, 2.5, 2.6**

- [ ] 2.8 Implement Tool_Call_Card component
  - Create collapsible card with header showing tool name, summary, execution time
  - Implement collapsed view with truncated summary (≤80 chars)
  - Implement expanded view with full input/output
  - Add spinner and elapsed time counter during execution (update every 100ms)
  - Add error badge indicator for failed tool calls
  - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6_

- [ ]* 2.9 Write property tests for tool cards
  - **Property 9: Tool Call Card Truncation and Expansion**
  - **Validates: Requirements 3.3, 3.4**

- [ ] 2.10 Implement Permission_Gate toggle section
  - Create toggles for: Apply File Edits, Run Terminal Commands, Delete Files, Call External APIs
  - Set all toggles to enabled by default
  - Send POST /permissions on toggle change during active session
  - Render approval cards when permissions are disabled
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8_

- [ ] 2.11 Implement model selector UI
  - Create dropdown populated from ModelRouter discovery
  - Select first model by default
  - Update list when new models discovered (within 2 seconds)
  - Send model selection to AgentCoordinator
  - _Requirements: 9.1, 9.2, 9.3_

- [ ]* 2.12 Write property tests for model selection
  - **Property 23: Model Selection Application**
  - **Property 24: Cloud Model Visibility**
  - **Validates: Requirements 9.3, 9.5**

- [ ] 2.13 Implement debug card component
  - Render error message truncated to ≤200 chars with expand option
  - Display full fix strategy text
  - Show error badge for failed debug attempts
  - _Requirements: 5.4_

- [ ]* 2.14 Write property test for debug card rendering
  - **Property 13: Debug Card Rendering with Truncation**
  - **Validates: Requirements 5.4**

- [ ] 2.15 Implement iteration counter in Chat_Thread header
  - Display "Iteration N of M" format
  - Update counter on iteration completion events
  - _Requirements: 5.5_

- [ ]* 2.16 Write property test for iteration counter
  - **Property 14: Iteration Counter Updates**
  - **Validates: Requirements 5.5**

- [ ] 2.17 Checkpoint - Ensure all UI components render correctly
  - Ensure all tests pass, ask the user if questions arise.

### Phase 3: Context Management and Episode Storage

- [ ] 3.1 Implement Context_Manager with token counting
  - Create `packages/context-manager/src/manager.ts`
  - Implement token counting using tiktoken library
  - Add `addEntry()`, `removeEntry()`, `getUtilization()` methods
  - Track lastAccessedTime for each IContextEntry
  - _Requirements: 6.5_

- [ ] 3.2 Implement LRU eviction in Context_Manager
  - Add `evictToThreshold()` method (70% threshold)
  - Evict file contents one at a time, least-recently-used first
  - Preserve message history, planning context, recently accessed files (<2 mins)
  - Add `touchEntry()` method to update lastAccessedTime
  - _Requirements: 6.5_

- [ ]* 3.3 Write property test for context eviction
  - **Property 18: Context Window Eviction**
  - **Validates: Requirements 6.5**

- [ ] 3.4 Add search_workspace tool to ToolRuntime
  - Implement workspace file tree scanning
  - Extract exported symbols (functions, classes, interfaces)
  - Add 30-second timeout with partial results fallback
  - Return ISymbolInfo[] and file paths
  - _Requirements: 6.1, 6.6_

- [ ] 3.5 Add read_file tool to ToolRuntime
  - Implement file content reading
  - Handle file not found and permission errors
  - Return success/error result with content
  - _Requirements: 6.3, 6.4_

- [ ]* 3.6 Write property tests for context loading
  - **Property 16: Context Passed to ModelRouter**
  - **Property 17: File Reference Loading**
  - **Validates: Requirements 6.2, 6.3**

- [ ] 3.7 Create SQLite episode store schema
  - Create database schema with episodes table
  - Fields: episodeId, sessionId, goalText, outcome, filePathsModified, testResultSummary, iterationCount, errorMessage, timestamp, duration
  - Create indexes on timestamp and outcome columns
  - _Requirements: 7.1, 7.3_

- [ ] 3.8 Implement episode write and query methods in AgentCoordinator
  - Add `saveEpisode()` method writing records on session conclusion
  - Add `loadEpisodeHistory()` method querying 5 most-recent successful episodes
  - Include episode summaries (≤150 tokens each) in system prompt
  - Handle write failures gracefully (log and continue)
  - _Requirements: 7.1, 7.2, 7.6_

- [ ] 3.9 Implement loadWorkspaceContext() in AgentCoordinator
  - Invoke search_workspace at session start
  - Add results to contextWindow as IContextEntry[]
  - Pass context to ModelRouter system prompt for all LLM calls
  - Emit context_warning event if search returns zero results or times out
  - _Requirements: 6.1, 6.2, 6.6_

- [ ] 3.10 Checkpoint - Ensure context management and storage work correctly
  - Ensure all tests pass, ask the user if questions arise.

### Phase 4: Model Discovery and Selection

- [ ] 4.1 Extend ModelRouter with model discovery
  - Scan localhost ports for Ollama (11434) and LMStudio (1234)
  - Check for cloud provider API keys (OpenAI, Anthropic)
  - Create IModelInfo[] list with provider metadata
  - Implement `discoverModels()` method
  - _Requirements: 9.1, 9.2, 9.5_

- [ ] 4.2 Implement dynamic model selection API
  - Add `selectActiveModel(modelName)` method
  - Add `getAvailableModels()` method returning IModelInfo[]
  - Use selected model for generateCompletion() calls
  - Ensure in-flight calls complete with previous model
  - _Requirements: 9.2, 9.3_

- [ ] 4.3 Add periodic rediscovery
  - Implement 30-second interval for rescanning providers
  - Emit model_discovered events when new models become available
  - Update Agent_Panel model selector within 2 seconds
  - _Requirements: 9.2_

- [ ] 4.4 Implement model timeout detection
  - Add 10-second timeout for generateCompletion() calls
  - Cancel in-flight LLM call on timeout
  - Emit model_unavailable event with model name and provider
  - _Requirements: 9.6, 9.7_

- [ ] 4.5 Add cloud model support with setting gate
  - Check `agentide.ai.allowCloudModels` setting
  - Include OpenAI and Anthropic models only when enabled
  - Filter cloud models from selector when disabled
  - _Requirements: 9.5_

- [ ] 4.6 Implement "No local model available" warning
  - Display warning when all local providers fail (10 second timeout)
  - Disable goal input field until provider reachable
  - Re-check reachability every 30 seconds
  - Restore normal state when provider available
  - _Requirements: 9.4_

- [ ] 4.7 Checkpoint - Ensure model discovery and selection work correctly
  - Ensure all tests pass, ask the user if questions arise.

### Phase 5: Slash Commands and Session Control

- [ ] 5.1 Implement /refine command parsing
  - Detect messages starting with "/refine " prefix
  - Extract 1-2000 characters of text following prefix
  - Validate length (reject empty or >2000 chars)
  - Display validation error in Chat_Thread on failure
  - _Requirements: 8.1, 8.2, 8.3_

- [ ]* 5.2 Write property tests for /refine command
  - **Property 20: Goal Refinement**
  - **Property 21: Refine Command Validation**
  - **Validates: Requirements 8.1, 8.2, 8.4**

- [ ] 5.3 Implement goal update logic in AgentCoordinator
  - Add `refineGoal(newGoal)` method
  - Update activeSession goalText
  - Discard current Planner output
  - Restart planning with updated goal
  - Retain prior message history in Chat_Thread
  - _Requirements: 8.1, 8.4_

- [ ] 5.4 Implement /cancel command
  - Detect "/cancel" message
  - Abort current iteration in AgentCoordinator
  - Terminate in-progress tool calls and subprocess tasks
  - Emit `cancelled` event
  - Return input field to idle state
  - Display cancellation notice in Chat_Thread
  - _Requirements: 8.5, 8.6_

- [ ] 5.5 Implement /status command
  - Detect "/status" message
  - Render status card showing current phase, iterations used, elapsed time (HH:MM:SS)
  - Only display when Agent_Session is active
  - Display "No active session" when session inactive
  - _Requirements: 8.7, 8.8_

- [ ]* 5.6 Write property test for /status command
  - **Property 22: Status Command Response**
  - **Validates: Requirements 8.7**

- [ ] 5.7 Implement session history view UI
  - Add "View History" button in Agent_Panel
  - Switch Chat_Thread to read-only history mode
  - List past Agent_Sessions sorted by timestamp descending
  - _Requirements: 7.4_

- [ ] 5.8 Implement session replay from episode store
  - Query episode store for selected past session
  - Display full Chat_Thread in read-only mode
  - Include all Change_Proposals, Tool_Call_Cards, messages in original order
  - _Requirements: 7.5_

- [ ]* 5.9 Write property test for session history replay
  - **Property 19: Session History Replay**
  - **Validates: Requirements 7.5**

- [ ] 5.10 Implement appendMessage() in AgentCoordinator
  - Add method to append follow-up messages to active session
  - Preserve sessionId, iteration count, message history
  - Continue task planning without resetting session state
  - _Requirements: 1.4_

- [ ]* 5.11 Write property test for session context preservation
  - **Property 2: Session Context Preservation on Follow-Up**
  - **Validates: Requirements 1.4**

- [ ] 5.12 Checkpoint - Ensure slash commands and session control work correctly
  - Ensure all tests pass, ask the user if questions arise.

### Phase 6: Accessibility and Keyboard Navigation

- [ ] 6.1 Add Ctrl+Shift+A keyboard shortcut
  - Register keyboard shortcut in VS Code extension
  - Focus Agent_Panel input field on activation
  - Display visible focus indicator (2px solid outline, --vscode-focusBorder color)
  - _Requirements: 10.1_

- [ ] 6.2 Implement Tab navigation for proposal buttons
  - Make Apply, Reject, Edit Before Apply buttons keyboard reachable
  - Enable Enter key activation
  - Return focus to input field after action completes
  - _Requirements: 10.2_

- [ ]* 6.3 Write property test for keyboard accessibility
  - **Property 25: Keyboard Accessibility for Proposals**
  - **Validates: Requirements 10.2**

- [ ] 6.4 Add ARIA attributes to Chat_Thread
  - Set role="log" on Chat_Thread container
  - Set aria-live="polite" for screen reader announcements
  - Ensure new messages announced as they appear
  - _Requirements: 10.3_

- [ ] 6.5 Implement keyboard toggle for Tool_Call_Cards
  - Allow Space key to toggle expanded/collapsed state
  - Set aria-expanded="true" when expanded
  - Set aria-expanded="false" when collapsed
  - _Requirements: 10.4_

- [ ]* 6.6 Write property test for tool card keyboard toggle
  - **Property 26: Tool Card Keyboard Toggle**
  - **Validates: Requirements 10.4**

- [ ] 6.7 Verify high-contrast theme support
  - Audit all Agent_Panel stylesheets
  - Replace hardcoded colors with VS Code CSS custom properties (--vscode-*)
  - Ensure no hex, rgb(), or hsl() color values remain
  - Test with high-contrast themes
  - _Requirements: 10.5_

- [ ] 6.8 Checkpoint - Ensure accessibility and keyboard navigation work correctly
  - Ensure all tests pass, ask the user if questions arise.

### Phase 7: Testing and Polish

- [ ] 7.1 Set up property-based testing infrastructure
  - Install fast-check library for TypeScript
  - Create test utilities for generating test data (validMessageGen, diffBlockGen, etc.)
  - Set up test harness for running 100 iterations per property test
  - Create test fixtures for Agent_Panel, Daemon, AgentCoordinator

- [ ]* 7.2 Write remaining property-based tests (if not already covered)
  - Review all 26 correctness properties from design document
  - Identify any properties not yet covered by previous tasks
  - Write property tests for remaining properties (100 iterations each)
  - Tag each test with feature name and property number

- [ ] 7.3 Write unit tests for Agent_Panel components
  - Test message rendering (User, Agent, System bubbles)
  - Test input validation (empty, whitespace, length limits)
  - Test Inline_Diff_Viewer parsing and rendering
  - Test Tool_Call_Card expand/collapse and timing display
  - Test Permission_Gate toggle state management

- [ ] 7.4 Write unit tests for Daemon endpoints
  - Test POST /start endpoint (valid/invalid requests)
  - Test POST /cancel endpoint
  - Test POST /permissions endpoint
  - Test GET /events SSE stream (event format, connection handling)

- [ ] 7.5 Write unit tests for AgentCoordinator
  - Test proposeChange() event emission and approval flow
  - Test executeToolWithEvent() wrapping and event emission
  - Test refineGoal() goal update and planner restart
  - Test appendMessage() context preservation
  - Test saveEpisode() and loadEpisodeHistory()

- [ ] 7.6 Write unit tests for Context_Manager
  - Test token counting accuracy
  - Test LRU eviction logic (evict least-recently-used first)
  - Test preservation of message history and planning context
  - Test getUtilization() calculation

- [ ] 7.7 Write unit tests for ModelRouter
  - Test model discovery (Ollama, LMStudio, OpenAI, Anthropic)
  - Test dynamic model selection
  - Test timeout detection (10 seconds)
  - Test cloud model filtering based on setting

- [ ] 7.8 Write unit tests for ToolRuntime
  - Test checkPermission() gating logic
  - Test readFile() error handling
  - Test searchWorkspace() timeout and partial results
  - Test approval callback flow

- [ ] 7.9 Write integration tests for VS Code diff editor
  - Test Edit Before Apply flow (open diff editor, apply adjusted diff)
  - Test rejection on diff editor close
  - Test Apply button focus return after confirmation

- [ ] 7.10 Write integration tests for VS Code pseudoterminal
  - Test terminal command execution via Daemon
  - Test stdout/stderr streaming
  - Test terminal result forwarding to AgentCoordinator

- [ ] 7.11 Write integration tests for SQLite episode store
  - Test episode record write and query
  - Test concurrent access handling
  - Test write failure graceful degradation

- [ ] 7.12 Performance testing for event handling
  - Verify <500ms UI response time for all event types
  - Test with high message throughput (100+ events/second)
  - Profile rendering performance for large Chat_Threads (1000+ messages)

- [ ] 7.13 End-to-end integration test for full workflow
  - Test complete session: goal submission → planning → coding → proposal approval → execution → success
  - Test error recovery: test failure → debugger → retry → success
  - Test cancellation: active session → /cancel → graceful abort
  - Test goal refinement: active session → /refine → updated planning

- [ ] 7.14 Bug fixes and polish based on test results
  - Address any failing tests
  - Fix edge cases discovered during property testing
  - Polish UI styling and animations
  - Optimize performance bottlenecks

- [ ] 7.15 Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- All code will be written in **TypeScript** following existing codebase conventions
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation after each phase
- Property tests validate universal correctness properties (26 total from design document)
- Unit tests validate specific examples and edge cases
- Integration tests verify component interactions and external dependencies
- The 7 phases can be executed sequentially, with each phase building on the previous
- Total estimated effort: 21-31 days (4-6 weeks)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.3"] },
    { "id": 1, "tasks": ["1.2", "1.4", "1.5", "1.7"] },
    { "id": 2, "tasks": ["1.6", "1.8"] },
    { "id": 3, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 4, "tasks": ["2.2", "2.3", "2.4", "3.2", "3.4", "3.7", "4.2"] },
    { "id": 5, "tasks": ["2.5", "2.6", "2.8", "2.10", "2.11", "2.13", "2.15", "3.3", "3.5", "3.9", "4.3", "4.4"] },
    { "id": 6, "tasks": ["2.7", "2.9", "2.12", "2.14", "2.16", "3.6", "3.8", "4.5", "4.6"] },
    { "id": 7, "tasks": ["5.1", "5.4", "5.5", "5.7", "5.10"] },
    { "id": 8, "tasks": ["5.2", "5.3", "5.6", "5.8", "5.9", "5.11"] },
    { "id": 9, "tasks": ["6.1", "6.2", "6.4", "6.5", "6.7"] },
    { "id": 10, "tasks": ["6.3", "6.6"] },
    { "id": 11, "tasks": ["7.1"] },
    { "id": 12, "tasks": ["7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8"] },
    { "id": 13, "tasks": ["7.9", "7.10", "7.11", "7.12"] },
    { "id": 14, "tasks": ["7.13"] },
    { "id": 15, "tasks": ["7.14"] }
  ]
}
```
