import { Event } from 'vs/base/common/event';
export declare const IAgentService: any;
export interface IAgentStatus {
    state: 'idle' | 'planning' | 'coding' | 'reviewing' | 'executing' | 'debugging' | 'paused';
    currentGoal?: string;
    currentStep?: string;
    activeTaskId?: string;
    iterationsUsed: number;
    maxIterations: number;
    runtimeUsedMs: number;
    maxRuntimeMs: number;
}
export interface IAgentTaskRequest {
    goal: string;
    maxIterations?: number;
    maxRuntimeMs?: number;
    permissions?: {
        workspace_read: boolean;
        workspace_write: boolean;
        shell_execute: boolean;
        git_commit: boolean;
        internet_access: boolean;
    };
}
export interface IAgentService {
    readonly _serviceBrand: undefined;
    readonly onDidChangeStatus: Event<IAgentStatus>;
    startTask(request: IAgentTaskRequest): Promise<string>;
    togglePause(taskId: string): Promise<void>;
    cancelTask(taskId: string): Promise<void>;
    getStatus(): Promise<IAgentStatus>;
    isDaemonConnected(): Promise<boolean>;
}
