import { IProposalEvent, IToolCallEvent, IDebugStartEvent, IBudgetExceededEvent, IModelUnavailableEvent, IContextWarningEvent, IApplyErrorEvent } from './types';
export declare class AgentDaemon {
    private readonly port;
    private readonly workspaceDir;
    private readonly dbPath;
    private server;
    private coordinator;
    private currentStatus;
    private sseClients;
    private pendingTerminalCommands;
    constructor(port: number, workspaceDir: string, dbPath: string);
    private executeTerminalCommandOnClient;
    start(): Promise<void>;
    private broadcast;
    /**
     * Typed event emission methods for new SSE event types
     */
    /**
     * Emit a proposal event before applying a Change_Proposal to disk
     * Requirements: 2.1, 2.4
     */
    emitProposal(event: IProposalEvent): void;
    /**
     * Emit a tool call event when AgentCoordinator invokes a tool
     * Requirements: 3.1
     */
    emitToolCall(event: IToolCallEvent): void;
    /**
     * Emit a debug start event when entering the Debugger phase
     * Requirements: 5.3
     */
    emitDebugStart(event: IDebugStartEvent): void;
    /**
     * Emit a budget exceeded event when iteration limit is reached
     * Requirements: 5.6
     */
    emitBudgetExceeded(event: IBudgetExceededEvent): void;
    /**
     * Emit a model unavailable event when selected model fails to respond
     * Requirements: 9.6
     */
    emitModelUnavailable(event: IModelUnavailableEvent): void;
    /**
     * Emit a context warning event when workspace search fails
     * Requirements: 6.6
     */
    emitContextWarning(event: IContextWarningEvent): void;
    /**
     * Emit an apply error event when disk write fails for a Change_Proposal
     * Requirements: 2.4
     */
    emitApplyError(event: IApplyErrorEvent): void;
    private sendError;
    private mapPermissionStateToWorkspacePermissions;
    stop(): Promise<void>;
}
