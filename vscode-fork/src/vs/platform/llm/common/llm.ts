import { createDecorator } from 'vs/platform/instantiation/common/instantiation';
import { Event } from 'vs/base/common/event';

export const ILLMService = createDecorator<ILLMService>('llmService');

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

	// Scans standard ports (11434, 8080, 8000) and processes for local servers
	discoverModels(): Promise<ILLMModel[]>;

	// Returns currently configured model list
	getAvailableModels(): Promise<ILLMModel[]>;

	// Retrieve active model ID
	getActiveModel(): Promise<string>;

	// Select a model to route commands to
	setActiveModel(modelId: string): Promise<void>;

	// Set allowCloudModels settings flag
	setAllowCloud(allow: boolean): Promise<void>;

	// Retrieve historical local performance stats from SQLite for smart routing
	getBenchmarkStats(modelId?: string): Promise<IModelBenchmarkStats[]>;

	// Trigger a standard performance benchmark for discovered models
	runModelBenchmark(modelId: string): Promise<IModelBenchmarkStats>;
}
