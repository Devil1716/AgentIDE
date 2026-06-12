export interface ITestResult {
    success: boolean;
    totalTests: number;
    passed: number;
    failed: number;
    durationMs: number;
    rawOutput: string;
    errorSummary?: string;
}
export declare class TestRunnerService {
    private readonly workspaceDir;
    private readonly executeTerminalCommand?;
    private sandbox;
    constructor(workspaceDir: string, executeTerminalCommand?: (binary: string, args: string[]) => Promise<{
        exitCode: number;
        stdout: string;
        stderr: string;
    }>);
    runTests(testCommand?: string): Promise<ITestResult>;
    private parseOutput;
}
