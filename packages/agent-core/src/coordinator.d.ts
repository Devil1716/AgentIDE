import { IWorkspacePermissions } from '../../tool-runtime/src/runtime';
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
    private readonly executeTerminalCommand?;
    private toolRuntime;
    private modelRouter;
    private iterationsUsed;
    private maxIterations;
    private isCancelled;
    constructor(workspaceDir: string, dbPath: string, onStatusChange: (status: IAgentStatusEvent) => void, onTraceAdded: (trace: ITraceEvent) => void, onIterationStarted: (iter: IIterationEvent) => void, executeTerminalCommand?: (binary: string, args: string[]) => Promise<{
        exitCode: number;
        stdout: string;
        stderr: string;
    }>);
    initialize(): Promise<void>;
    cancel(): void;
    updatePermissions(perms: Partial<IWorkspacePermissions>): void;
    updateModel(modelName: string): void;
    executeGoal(goal: string, targetFile?: string, maxIter?: number): Promise<boolean>;
    private runPlanner;
    private runCoder;
    private runDebugger;
}
