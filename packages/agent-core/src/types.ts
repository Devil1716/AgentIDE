/**
 * Event Protocol Types for AgentIDE Interactive Agent
 * 
 * This file defines TypeScript interfaces for all Server-Sent Events (SSE)
 * emitted by the Daemon to connected Agent_Panel clients.
 */

/**
 * Base SSE event structure
 */
export interface ISSEEvent {
	type: string;
	data: unknown;
}

/**
 * Status event - emitted when AgentCoordinator phase or iteration count changes
 */
export interface IStatusEvent {
	state: 'idle' | 'planning' | 'coding' | 'reviewing' | 'executing' | 'debugging';
	currentStep?: string;        // e.g., "Writing code (attempt 3)"
	iterationsUsed: number;
	maxIterations: number;
}

/**
 * Proposal event - emitted before applying a Change_Proposal to disk
 */
export interface IProposalEvent {
	proposalId: string;          // Unique identifier for this proposal
	targetFilePath: string;
	diffBlock: string;           // SEARCH/REPLACE diff text
	linesAdded: number;
	linesRemoved: number;
	requiresApproval: boolean;   // True if "Apply File Edits" permission is disabled
}

/**
 * Tool call event - emitted when AgentCoordinator invokes a tool
 */
export interface IToolCallEvent {
	toolCallId: string;
	toolName: string;
	inputArgs: Record<string, unknown>;
	output?: string;
	error?: string;
	startTime: number;           // Unix timestamp in ms
	endTime?: number;            // Unix timestamp in ms
	duration?: number;           // Milliseconds
}

/**
 * Debug start event - emitted when AgentCoordinator enters the Debugger phase
 */
export interface IDebugStartEvent {
	errorMessage: string;        // Full error text from test execution
	failingTestName?: string;
	fixStrategy: string;         // Debug analysis and recommended fix
	iteration: number;
}

/**
 * Budget exceeded event - emitted when iteration count reaches maxIterations
 */
export interface IBudgetExceededEvent {
	iterationsUsed: number;
	maxIterations: number;
	finalTestOutput: string;
}

/**
 * Cancelled event - emitted when user sends /cancel command
 */
export interface ICancelledEvent {
	reason: 'user_requested';
	iterationsCompleted: number;
}

/**
 * Finished event - emitted when AgentCoordinator completes goal
 */
export interface IFinishedEvent {
	success: boolean;
	iterationsUsed: number;
	testOutput?: string;
	errorMessage?: string;
}

/**
 * Model unavailable event - emitted when selected model fails to respond
 */
export interface IModelUnavailableEvent {
	modelName: string;
	provider: string;
	timeoutSeconds: number;
}

/**
 * Context warning event - emitted when workspace search fails or returns no results
 */
export interface IContextWarningEvent {
	warningType: 'workspace_empty' | 'workspace_unreadable' | 'search_timeout';
	message: string;
}

/**
 * Apply error event - emitted when disk write fails for a Change_Proposal
 */
export interface IApplyErrorEvent {
	proposalId: string;
	targetFilePath: string;
	errorMessage: string;
}

/**
 * Trace event - legacy compatibility event for general logging
 */
export interface ITraceEvent {
	type: 'plan' | 'edit' | 'success' | 'failure' | 'repair';
	title: string;
	description: string;
	details?: string;
}

/**
 * Iteration event - emitted when a new iteration starts
 */
export interface IIterationEvent {
	iterationNumber: number;
	maxIterations: number;
	phase: string;
}

/**
 * Terminal execution event - emitted when a terminal command starts
 */
export interface ITerminalExecuteEvent {
	id: string;
	binary: string;
	args: string[];
}

/**
 * Terminal data event - emitted when terminal command produces output
 */
export interface ITerminalDataEvent {
	id: string;
	data: string;
}

/**
 * Terminal exit event - emitted when terminal command completes
 */
export interface ITerminalExitEvent {
	id: string;
	exitCode: number;
}

/**
 * Error event - emitted for general error conditions
 */
export interface IErrorEvent {
	message: string;
}

/**
 * Permission state configuration
 */
export interface IPermissionState {
	applyFileEdits: boolean;      // Default: true
	runTerminalCommands: boolean; // Default: true
	deleteFiles: boolean;         // Default: true
	callExternalAPIs: boolean;    // Default: true
}

/**
 * Change proposal representation
 */
export interface IChangeProposal {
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

/**
 * Tool call representation
 */
export interface IToolCall {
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

/**
 * Chat message representation
 */
export interface IChatMessage {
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

/**
 * Debug information
 */
export interface IDebugInfo {
	errorMessage: string;
	failingTestName?: string;
	fixStrategy: string;
	iteration: number;
}

/**
 * Agent session representation
 */
export interface IAgentSession {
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

/**
 * Context entry for context window management
 */
export interface IContextEntry {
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

/**
 * Episode record for session history
 */
export interface IEpisodeRecord {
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

/**
 * Model information for model discovery
 */
export interface IModelInfo {
	modelName: string;
	provider: 'ollama' | 'lmstudio' | 'openai' | 'anthropic';
	endpoint: string;
	isCloud: boolean;
	isAvailable: boolean;
}

/**
 * Symbol information from workspace search
 */
export interface ISymbolInfo {
	name: string;
	kind: 'function' | 'class' | 'interface' | 'type' | 'variable' | 'constant';
	filePath: string;
	line: number;
	signature?: string;
}
