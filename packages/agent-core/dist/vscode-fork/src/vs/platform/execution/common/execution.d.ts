import { Event } from 'vs/base/common/event';
export declare const IExecutionService: any;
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
    getPermissions(): Promise<IWorkspacePermissions>;
    updatePermissions(permissions: Partial<IWorkspacePermissions>): Promise<void>;
    executeCommand(request: IExecutionRequest): Promise<IExecutionResult>;
    requestUserPermission(action: string, detail: string): Promise<boolean>;
}
