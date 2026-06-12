import * as http from 'http';

export interface ILocalProvider {
	id: string;
	name: string;
	provider: 'ollama' | 'llamacpp' | 'vllm' | 'cloud_mock';
	url: string;
	status: 'online' | 'offline';
	models: string[];
}

export class ModelDiscovery {
	private standardEndpoints = [
		{ provider: 'ollama', url: 'http://127.0.0.1:11434', pingPath: '/api/tags' },
		{ provider: 'vllm', url: 'http://127.0.0.1:8000', pingPath: '/v1/models' },
		{ provider: 'llamacpp', url: 'http://127.0.0.1:8080', pingPath: '/v1/models' } // llama.cpp OpenAI-compatible API
	];

	public async scanLocalProviders(): Promise<ILocalProvider[]> {
		const results: ILocalProvider[] = [];

		for (const endpoint of this.standardEndpoints) {
			try {
				const isOnline = await this.pingEndpoint(endpoint.url, endpoint.pingPath);
				if (isOnline) {
					const models = await this.fetchModels(endpoint.provider, endpoint.url);
					results.push({
						id: endpoint.provider,
						name: `${endpoint.provider.toUpperCase()} Local Server`,
						provider: endpoint.provider as any,
						url: endpoint.url,
						status: 'online',
						models
					});
				} else {
					results.push({
						id: endpoint.provider,
						name: `${endpoint.provider.toUpperCase()} Local Server`,
						provider: endpoint.provider as any,
						url: endpoint.url,
						status: 'offline',
						models: []
					});
				}
			} catch {
				results.push({
					id: endpoint.provider,
					name: `${endpoint.provider.toUpperCase()} Local Server`,
					provider: endpoint.provider as any,
					url: endpoint.url,
					status: 'offline',
					models: []
				});
			}
		}

		// Always append a fallback mock local provider for smooth offline demo compatibility
		results.push({
			id: 'cloud_mock',
			name: 'Local Mock Environment Coder',
			provider: 'cloud_mock',
			url: 'mock://local',
			status: 'online',
			models: ['deepseek-coder-6.7b', 'qwen2.5-coder-7b', 'codestral-22b', 'llama3-8b', 'phi3-mini']
		});

		return results;
	}

	private pingEndpoint(url: string, path: string): Promise<boolean> {
		return new Promise((resolve) => {
			const parsed = new URL(url);
			const req = http.request({
				hostname: parsed.hostname,
				port: parsed.port,
				path: path,
				method: 'GET',
				timeout: 500
			}, (res) => {
				resolve(res.statusCode === 200 || res.statusCode === 404 || res.statusCode === 401);
			});

			req.on('error', () => resolve(false));
			req.on('timeout', () => {
				req.destroy();
				resolve(false);
			});
			req.end();
		});
	}

	private fetchModels(provider: string, url: string): Promise<string[]> {
		return new Promise((resolve) => {
			const parsed = new URL(url);
			let path = '/v1/models';
			if (provider === 'ollama') {
				path = '/api/tags';
			}

			const req = http.get({
				hostname: parsed.hostname,
				port: parsed.port,
				path: path,
				timeout: 1000
			}, (res) => {
				let data = '';
				res.on('data', chunk => data += chunk);
				res.on('end', () => {
					try {
						const json = JSON.parse(data);
						if (provider === 'ollama') {
							const models = json.models ? json.models.map((m: any) => m.name) : [];
							resolve(models.length > 0 ? models : ['deepseek-coder:base']);
						} else if (json.data) {
							resolve(json.data.map((m: any) => m.id));
						} else {
							resolve(['qwen-coder']);
						}
					} catch {
						resolve(['qwen-coder']);
					}
				});
			});

			req.on('error', () => resolve(['qwen-coder']));
			req.end();
		});
	}
}
