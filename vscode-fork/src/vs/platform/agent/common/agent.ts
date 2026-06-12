import { createDecorator } from 'vs/platform/instantiation/common/instantiation';
import { Event } from 'vs/base/common/event';

export const IAgentService = createDecorator<IAgentService>('agentService');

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

	// Event fired when the status of the agent process updates
	readonly onDidChangeStatus: Event<IAgentStatus>;

	// Start an autonomous coding task with a goal and settings
	startTask(request: IAgentTaskRequest): Promise<string>;

	// Pause or resume the currently executing task
	togglePause(taskId: string): Promise<void>;

	// Abruptly terminate the executing task
	cancelTask(taskId: string): Promise<void>;

	// Fetch current execution status
	getStatus(): Promise<IAgentStatus>;

	// Query connection state to the isolated background Daemon Process
	isDaemonConnected(): Promise<boolean>;
}
