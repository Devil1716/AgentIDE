export interface ILocalProvider {
    id: string;
    name: string;
    provider: 'ollama' | 'llamacpp' | 'vllm' | 'cloud_mock';
    url: string;
    status: 'online' | 'offline';
    models: string[];
}
export declare class ModelDiscovery {
    private standardEndpoints;
    scanLocalProviders(): Promise<ILocalProvider[]>;
    private pingEndpoint;
    private fetchModels;
}
