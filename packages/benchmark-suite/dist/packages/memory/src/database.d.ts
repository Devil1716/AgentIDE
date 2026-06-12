export interface IEpisodicRecord {
    id?: number;
    taskType: string;
    errorPattern: string;
    successfulFix: string;
    successScore: number;
    iterationsCount: number;
    timestamp?: string;
}
export interface ISemanticRecord {
    id?: number;
    category: string;
    key: string;
    content: string;
    metadata?: string;
}
export interface IProjectMemory {
    key: string;
    value: string;
    updatedAt?: string;
}
export declare class MemoryDatabase {
    private readonly dbPath;
    private db;
    constructor(dbPath: string);
    initialize(): Promise<void>;
    saveEpisode(episode: IEpisodicRecord): Promise<void>;
    findSimilarEpisodes(errorText: string): Promise<IEpisodicRecord[]>;
    saveSemanticRecord(record: ISemanticRecord): Promise<void>;
    searchSemantic(queryText: string): Promise<ISemanticRecord[]>;
    saveProjectConfig(key: string, value: string): Promise<void>;
    getProjectConfig(key: string): Promise<string | null>;
    close(): Promise<void>;
}
