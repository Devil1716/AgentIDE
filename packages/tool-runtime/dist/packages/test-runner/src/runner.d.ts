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
    private sandbox;
    constructor(workspaceDir: string);
    runTests(testCommand?: string): Promise<ITestResult>;
    private parseOutput;
}
