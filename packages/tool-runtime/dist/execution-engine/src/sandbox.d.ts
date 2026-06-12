export interface ISandboxResult {
    exitCode: number;
    stdout: string;
    stderr: string;
    runtimeMs: number;
    timeoutTriggered: boolean;
}
export declare class ExecutionSandbox {
    private readonly workspaceDir;
    constructor(workspaceDir: string);
    runPythonCode(scriptPath: string, args?: string[], timeoutMs?: number): Promise<ISandboxResult>;
    runNodeCode(scriptPath: string, args?: string[], timeoutMs?: number): Promise<ISandboxResult>;
    private executeProcess;
}
