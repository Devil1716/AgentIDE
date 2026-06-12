export interface ISandboxResult {
    exitCode: number;
    stdout: string;
    stderr: string;
    runtimeMs: number;
    timeoutTriggered: boolean;
}
export declare class ExecutionSandbox {
    private readonly workspaceDir;
    private readonly executeTerminalCommand?;
    constructor(workspaceDir: string, executeTerminalCommand?: (binary: string, args: string[]) => Promise<{
        exitCode: number;
        stdout: string;
        stderr: string;
    }>);
    runPythonCode(scriptPath: string, args?: string[], timeoutMs?: number): Promise<ISandboxResult>;
    runNodeCode(scriptPath: string, args?: string[], timeoutMs?: number): Promise<ISandboxResult>;
    private executeProcess;
}
