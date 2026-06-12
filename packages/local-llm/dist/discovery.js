"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ModelDiscovery = void 0;
const http = __importStar(require("http"));
class ModelDiscovery {
    standardEndpoints = [
        { provider: 'ollama', url: 'http://127.0.0.1:11434', pingPath: '/api/tags' },
        { provider: 'vllm', url: 'http://127.0.0.1:8000', pingPath: '/v1/models' },
        { provider: 'llamacpp', url: 'http://127.0.0.1:8080', pingPath: '/v1/models' } // llama.cpp OpenAI-compatible API
    ];
    async scanLocalProviders() {
        const results = [];
        for (const endpoint of this.standardEndpoints) {
            try {
                const isOnline = await this.pingEndpoint(endpoint.url, endpoint.pingPath);
                if (isOnline) {
                    const models = await this.fetchModels(endpoint.provider, endpoint.url);
                    results.push({
                        id: endpoint.provider,
                        name: `${endpoint.provider.toUpperCase()} Local Server`,
                        provider: endpoint.provider,
                        url: endpoint.url,
                        status: 'online',
                        models
                    });
                }
                else {
                    results.push({
                        id: endpoint.provider,
                        name: `${endpoint.provider.toUpperCase()} Local Server`,
                        provider: endpoint.provider,
                        url: endpoint.url,
                        status: 'offline',
                        models: []
                    });
                }
            }
            catch {
                results.push({
                    id: endpoint.provider,
                    name: `${endpoint.provider.toUpperCase()} Local Server`,
                    provider: endpoint.provider,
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
    pingEndpoint(url, path) {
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
    fetchModels(provider, url) {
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
                            const models = json.models ? json.models.map((m) => m.name) : [];
                            resolve(models.length > 0 ? models : ['deepseek-coder:base']);
                        }
                        else if (json.data) {
                            resolve(json.data.map((m) => m.id));
                        }
                        else {
                            resolve(['qwen-coder']);
                        }
                    }
                    catch {
                        resolve(['qwen-coder']);
                    }
                });
            });
            req.on('error', () => resolve(['qwen-coder']));
            req.end();
        });
    }
}
exports.ModelDiscovery = ModelDiscovery;
//# sourceMappingURL=discovery.js.map