export interface IBenchmarkProblem {
    id: number;
    name: string;
    goal: string;
    targetFile: string;
    expectedFunction: string;
}
export interface IBenchmarkReport {
    modelName: string;
    successRate: number;
    totalProblems: number;
    passedCount: number;
    totalIterations: number;
    totalRuntimeMs: number;
    problemDetails: Array<{
        name: string;
        success: boolean;
        iterations: number;
        runtimeMs: number;
    }>;
}
export declare class BenchmarkSuiteRunner {
    private readonly workspaceDir;
    private coordinator;
    private problems;
    constructor(workspaceDir: string, dbPath: string);
    runFullSuite(modelName: string): Promise<IBenchmarkReport>;
    private saveReportMarkdown;
}
