/*---------------------------------------------------------------------------------------------
 *  AgentIDE — LLM Platform Service Implementation
 *
 *  Bridges the workbench's ILLMService interface to the local-llm package,
 *  which performs real-time model discovery (Ollama / llama.cpp / vLLM).
 *
 *  Registration:
 *    registerSingleton(ILLMService, LLMService, InstantiationType.Eager)
 *  in  src/vs/workbench/services/agentide/llmService.contribution.ts
 *---------------------------------------------------------------------------------------------*/

import { ILLMService, ILLMModel, IModelBenchmarkStats } from '../../../platform/llm/common/llm.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../base/common/event.js';
import { IConfigurationService } from '../../../platform/configuration/common/configuration.js';

declare const require: any;

export class LLMService extends Disposable implements ILLMService {
	declare readonly _serviceBrand: undefined;

	private readonly _onDidChangeActiveModel = this._register(new Emitter<string>());
	private readonly _onDidChangeModels = this._register(new Emitter<void>());
	readonly onDidChangeActiveModel: Event<string> = this._onDidChangeActiveModel.event;
	readonly onDidChangeModels: Event<void> = this._onDidChangeModels.event;

	private _cachedModels: ILLMModel[] = [];
	private _activeModelId = 'deepseek-coder-6.7b';
	private _discovery: any;
	private _pollTimer: any;

	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService
	) {
		super();
		this._initDiscovery();
		this._pollDiscovery();
	}

	private _initDiscovery(): void {
		try {
			const { ModelDiscovery } = require('../../../../../../../packages/local-llm/src/discovery');
			this._discovery = new ModelDiscovery();
		} catch {
			// Browser fallback — return hard-coded catalogue
			this._discovery = null;
		}
	}

	async discoverModels(): Promise<ILLMModel[]> {
		if (!this._discovery) {
			this._cachedModels = this._hardcodedCatalogue();
			return this._cachedModels;
		}
		try {
			const providers: any[] = await this._discovery.scanLocalProviders();
			const models: ILLMModel[] = [];
			for (const p of providers) {
				if (p.status !== 'online') continue;
				for (const m of p.models) {
					models.push({
						id: m,
						name: this._friendlyName(m),
						provider: p.provider,
						status: 'online',
						contextLength: this._estimateContextWindow(m)
					});
				}
			}
			this._cachedModels = models.length > 0 ? models : this._hardcodedCatalogue();
		} catch {
			this._cachedModels = this._hardcodedCatalogue();
		}
		return this._cachedModels;
	}

	async getAvailableModels(): Promise<ILLMModel[]> {
		return this.discoverModels();
	}

	async getActiveModel(): Promise<string> {
		return this._activeModelId;
	}

	async setActiveModel(modelId: string): Promise<void> {
		this._activeModelId = modelId;
		this._onDidChangeActiveModel.fire(modelId);
	}

	async setAllowCloud(allow: boolean): Promise<void> {
		await this.configurationService.updateValue('agentide.ai.allowCloudModels', allow);
		this._onDidChangeModels.fire();
	}

	async getBenchmarkStats(modelId?: string): Promise<IModelBenchmarkStats[]> {
		const id = modelId ?? this._activeModelId;
		return [{
			modelId: id,
			taskType: 'general',
			successRate: 0,
			avgRuntimeMs: 0,
			avgIterations: 0,
			lastTested: new Date(0).toISOString()
		}];
	}

	async runModelBenchmark(modelId: string): Promise<IModelBenchmarkStats> {
		return {
			modelId,
			taskType: 'general',
			successRate: 0,
			avgRuntimeMs: 0,
			avgIterations: 0,
			lastTested: new Date().toISOString()
		};
	}

	// ── Internals ─────────────────────────────────────────────────────────────

	private _pollDiscovery(): void {
		this._pollTimer = setInterval(async () => {
			const prev = this._cachedModels.map(m => m.id).join(',');
			await this.getAvailableModels();
			const next = this._cachedModels.map(m => m.id).join(',');
			if (prev !== next) {
				this._onDidChangeModels.fire();
			}
		}, 15_000); // refresh every 15 seconds
	}

	private _friendlyName(modelId: string): string {
		const map: Record<string, string> = {
			'deepseek-coder-6.7b': 'DeepSeek Coder 6.7B',
			'deepseek-coder:6.7b': 'DeepSeek Coder 6.7B',
			'qwen2.5-coder-7b': 'Qwen2.5 Coder 7B',
			'qwen2.5-coder:7b': 'Qwen2.5 Coder 7B',
			'codestral-22b': 'Codestral 22B',
			'codestral:22b': 'Codestral 22B',
			'llama3:8b': 'Llama 3 8B',
			'llama3-8b': 'Llama 3 8B',
			'phi3:mini': 'Phi-3 Mini',
			'phi3-mini': 'Phi-3 Mini'
		};
		return map[modelId] ?? modelId;
	}

	private _estimateContextWindow(modelId: string): number {
		if (modelId.includes('codestral')) return 32_768;
		if (modelId.includes('qwen')) return 16_384;
		if (modelId.includes('deepseek')) return 16_384;
		if (modelId.includes('llama3')) return 8_192;
		return 4_096;
	}

	private _hardcodedCatalogue(): ILLMModel[] {
		return [
			{ id: 'deepseek-coder-6.7b', name: 'DeepSeek Coder 6.7B', provider: 'ollama', status: 'offline', contextLength: 16_384 },
			{ id: 'qwen2.5-coder-7b',    name: 'Qwen2.5 Coder 7B',    provider: 'ollama', status: 'offline', contextLength: 16_384 },
			{ id: 'codestral-22b',        name: 'Codestral 22B',        provider: 'ollama', status: 'offline', contextLength: 32_768 },
			{ id: 'llama3-8b',            name: 'Llama 3 8B',            provider: 'ollama', status: 'offline', contextLength: 8_192 },
			{ id: 'phi3-mini',            name: 'Phi-3 Mini',            provider: 'ollama', status: 'offline', contextLength: 4_096 }
		];
	}

	override dispose(): void {
		clearInterval(this._pollTimer);
		super.dispose();
	}
}
