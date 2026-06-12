export interface IBenchmarkStats {
    modelName: string;
    taskType: string;
    successRate: number;
    avgIterations: number;
    avgRuntimeMs: number;
}
export declare class ModelRouter {
    private readonly dbPath;
    private db;
    private discovery;
    private activeModel;
    private activeProvider;
    private activeProviderUrl;
    private allowCloudModels;
    constructor(dbPath: string);
    initialize(): Promise<void>;
    private seedDefaultBenchmarks;
    setAllowCloud(allow: boolean): void;
    selectActiveModel(modelName: string): Promise<void>;
    getActiveModelConfig(): {
        model: string;
        provider: "ollama" | "llamacpp" | "vllm" | "cloud_mock";
        url: string;
        allowCloud: boolean;
    };
    routeTaskType(taskType: string): Promise<string>;
    generateCompletion(prompt: string, taskType?: string): Promise<string>;
    recordBenchmarkStats(stats: IBenchmarkStats): Promise<void>;
    getHistoricalStats(): Promise<IBenchmarkStats[]>;
    private mockLocalInference;
    close(): Promise<void>;
}
