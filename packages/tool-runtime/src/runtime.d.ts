export interface IWorkspacePermissions {
    workspace_read: boolean;
    workspace_write: boolean;
    shell_execute: boolean;
    git_commit: boolean;
    internet_access: boolean;
}
export interface IToolResult {
    success: boolean;
    output: string;
    error?: string;
}
export declare class ToolRuntime {
    private readonly workspaceDir;
    private permissions;
    private testRunner;
    private sandbox;
    constructor(workspaceDir: string, initialPermissions?: Partial<IWorkspacePermissions>, executeTerminalCommand?: (binary: string, args: string[]) => Promise<{
        exitCode: number;
        stdout: string;
        stderr: string;
    }>);
    updatePermissions(perms: Partial<IWorkspacePermissions>): void;
    private verifyPermission;
    readFile(relativeFilePath: string): Promise<IToolResult>;
    writeFile(relativeFilePath: string, content: string): Promise<IToolResult>;
    editFileDiff(relativeFilePath: string, llmResponse: string): Promise<IToolResult>;
    private _extractCode;
    private _looksLikePython;
    private _findPythonStart;
    private _dropLeadingNarrative;
    searchWorkspace(query: string): Promise<IToolResult>;
    runTests(testCommand?: string): Promise<IToolResult>;
    runCommand(command: string, args?: string[]): Promise<IToolResult>;
    gitDiff(): Promise<IToolResult>;
    gitCommit(message: string): Promise<IToolResult>;
}
