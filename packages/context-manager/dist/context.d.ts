export interface ICodeChunk {
    filePath: string;
    startLine: number;
    endLine: number;
    content: string;
    summary: string;
}
export declare class ContextManager {
    private readonly maxTokens;
    private maxContextTokens;
    constructor(maxTokens?: number);
    chunkFile(filePath: string, fileContent: string): ICodeChunk[];
    compressContext(fileContent: string): string;
    estimateTokens(text: string): number;
    enforceBudget(prompts: string[], systemPrompt?: string): string[];
}
