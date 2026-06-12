import { Event } from 'vs/base/common/event';
export declare const ILLMService: any;
export interface ILLMModel {
    id: string;
    name: string;
    provider: 'ollama' | 'llamacpp' | 'vllm' | 'cloud_mock';
    status: 'online' | 'offline';
    parameters?: string;
    contextLength?: number;
}
export interface IModelBenchmarkStats {
    modelId: string;
    taskType: string;
    successRate: number;
    avgRuntimeMs: number;
    avgIterations: number;
    lastTested: string;
}
export interface ILLMService {
    readonly _serviceBrand: undefined;
    readonly onDidChangeActiveModel: Event<string>;
    readonly onDidChangeModels: Event<void>;
    discoverModels(): Promise<ILLMModel[]>;
    getAvailableModels(): Promise<ILLMModel[]>;
    getActiveModel(): Promise<string>;
    setActiveModel(modelId: string): Promise<void>;
    setAllowCloud(allow: boolean): Promise<void>;
    getBenchmarkStats(modelId?: string): Promise<IModelBenchmarkStats[]>;
    runModelBenchmark(modelId: string): Promise<IModelBenchmarkStats>;
}
