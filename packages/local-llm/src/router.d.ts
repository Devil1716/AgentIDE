export interface IBenchmarkStats {
    modelName: string;
    taskType: string;
    successRate: number;
    avgIterations: number;
    avgRuntimeMs: number;
}
export declare class ModelRouter {
    private readonly dbPath;
    private activeModel;
    constructor(dbPath: string);
    initialize(): Promise<void>;
    generateCompletion(prompt: string, taskType?: string): Promise<string>;
    private callOllama;
    recordBenchmarkStats(_stats: IBenchmarkStats): Promise<void>;
    getActiveModelConfig(): {
        model: string;
        provider: "ollama";
        url: string;
        allowCloud: boolean;
    };
    routeTaskType(_taskType: string): Promise<string>;
    selectActiveModel(modelName: string): Promise<void>;
    close(): Promise<void>;
    private mockLocalInference;
}
