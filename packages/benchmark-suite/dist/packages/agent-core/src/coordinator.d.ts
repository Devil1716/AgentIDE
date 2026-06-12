import { IWorkspacePermissions } from '../../../vscode-fork/src/vs/platform/execution/common/execution';
export interface IAgentStatusEvent {
    state: string;
    currentStep?: string;
    iterationsUsed: number;
    maxIterations: number;
}
export interface ITraceEvent {
    type: string;
    title: string;
    description: string;
    details?: string;
}
export interface IIterationEvent {
    iteration: number;
    plan: string;
    codeChanges?: string;
    testOutput?: string;
    isSuccess: boolean;
    repairStrategy?: string;
}
export declare class AgentCoordinator {
    private readonly workspaceDir;
    private readonly dbPath;
    private readonly onStatusChange;
    private readonly onTraceAdded;
    private readonly onIterationStarted;
    private toolRuntime;
    private modelRouter;
    private memoryDb;
    private contextManager;
    private iterationsUsed;
    private maxIterations;
    private activeTaskId;
    private isCancelled;
    constructor(workspaceDir: string, dbPath: string, onStatusChange: (status: IAgentStatusEvent) => void, onTraceAdded: (trace: ITraceEvent) => void, onIterationStarted: (iter: IIterationEvent) => void);
    initialize(): Promise<void>;
    cancel(): void;
    updatePermissions(perms: Partial<IWorkspacePermissions>): void;
    executeGoal(goal: string, targetFile?: string, maxIter?: number): Promise<boolean>;
    private runPlanner;
    private runCoder;
    private runReviewer;
    private runDebugger;
    private generateFailureReport;
}
