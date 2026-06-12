import { createDecorator } from 'vs/platform/instantiation/common/instantiation';
import { Event } from 'vs/base/common/event';

export const IExecutionService = createDecorator<IExecutionService>('executionService');

export interface IWorkspacePermissions {
	workspace_read: boolean;
	workspace_write: boolean;
	shell_execute: boolean;
	git_commit: boolean;
	internet_access: boolean;
}

export interface IExecutionRequest {
	command: string;
	args: string[];
	cwd: string;
	timeoutMs?: number;
}

export interface IExecutionResult {
	exitCode: number;
	stdout: string;
	stderr: string;
	runtimeMs: number;
}

export interface IExecutionService {
	readonly _serviceBrand: undefined;

	readonly onDidChangePermissions: Event<IWorkspacePermissions>;

	// Returns current granular permissions
	getPermissions(): Promise<IWorkspacePermissions>;

	// Set/Override granular permissions
	updatePermissions(permissions: Partial<IWorkspacePermissions>): Promise<void>;

	// Executes a command and intercepts via permissions.
	// If permissions do not allow, prompts the user inside the editor with a blocking modal.
	executeCommand(request: IExecutionRequest): Promise<IExecutionResult>;

	// Prompts user for a specific one-off command authorization
	requestUserPermission(action: string, detail: string): Promise<boolean>;
}
