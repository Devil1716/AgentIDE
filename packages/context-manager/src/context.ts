import * as fs from 'fs';
import * as path from 'path';

export interface ICodeChunk {
	filePath: string;
	startLine: number;
	endLine: number;
	content: string;
	summary: string;
}

export class ContextManager {
	private maxContextTokens: number = 8192; // Typical standard local LLM context limit

	constructor(private readonly maxTokens: number = 8192) {
		this.maxContextTokens = maxTokens;
	}

	// === CHUNKING ===

	public chunkFile(filePath: string, fileContent: string): ICodeChunk[] {
		const ext = path.extname(filePath);
		const lines = fileContent.split('\n');
		const chunks: ICodeChunk[] = [];

		// For Python/JS/TS, we can chunk based on class and function definitions (simple AST regex)
		if (ext === '.py' || ext === '.js' || ext === '.ts' || ext === '.tsx') {
			let currentChunkLines: string[] = [];
			let chunkStart = 1;

			for (let i = 0; i < lines.length; i++) {
				const line = lines[i];
				const isNewBlock = ext === '.py' 
					? /^\s*(class|def)\s+\w+/.test(line)
					: /^\s*(class|function|const|let|export)\s+\w+/.test(line);

				if (isNewBlock && currentChunkLines.length > 15) { // Chunk boundary met
					chunks.push({
						filePath,
						startLine: chunkStart,
						endLine: i,
						content: currentChunkLines.join('\n'),
						summary: `Chunk of lines ${chunkStart}-${i} in ${path.basename(filePath)}`
					});
					currentChunkLines = [line];
					chunkStart = i + 1;
				} else {
					currentChunkLines.push(line);
				}
			}

			if (currentChunkLines.length > 0) {
				chunks.push({
					filePath,
					startLine: chunkStart,
					endLine: lines.length,
					content: currentChunkLines.join('\n'),
					summary: `Final chunk of lines ${chunkStart}-${lines.length} in ${path.basename(filePath)}`
				});
			}
		} else {
			// Slide chunking for general text files (every 50 lines)
			const CHUNK_SIZE = 50;
			for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
				const chunkLines = lines.slice(i, i + CHUNK_SIZE);
				chunks.push({
					filePath,
					startLine: i + 1,
					endLine: Math.min(i + CHUNK_SIZE, lines.length),
					content: chunkLines.join('\n'),
					summary: `General text chunk ${i + 1}-${Math.min(i + CHUNK_SIZE, lines.length)} in ${path.basename(filePath)}`
				});
			}
		}

		return chunks;
	}

	// === CONTEXT COMPRESSION ===

	public compressContext(fileContent: string): string {
		const lines = fileContent.split('\n');
		const compressedLines: string[] = [];
		let isFoldingImports = false;

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];

			// Fold imports
			const isImport = /^\s*(import|require)\s+/.test(line);
			if (isImport) {
				if (!isFoldingImports) {
					compressedLines.push('// [AgentIDE: Collapsed Import Block]');
					isFoldingImports = true;
				}
				continue;
			} else {
				isFoldingImports = false;
			}

			// Drop long comment blocks
			const isComment = /^\s*(\/\/|\*|\/\*|\*\/|#)/.test(line);
			if (isComment && line.length > 80) {
				continue;
			}

			// Drop empty/blank lines if consecutive
			if (line.trim() === '' && compressedLines[compressedLines.length - 1]?.trim() === '') {
				continue;
			}

			compressedLines.push(line);
		}

		return compressedLines.join('\n');
	}

	// === TOKEN BUDGETING ===

	public estimateTokens(text: string): number {
		// A fast local approximation: ~4 characters per token
		return Math.round(text.length / 4.0);
	}

	public enforceBudget(prompts: string[], systemPrompt: string = ''): string[] {
		const systemTokens = this.estimateTokens(systemPrompt);
		let currentTokens = systemTokens;
		const approvedPrompts: string[] = [];

		// Start checking from the most recent prompt (end of array) backwards (sliding window)
		for (let i = prompts.length - 1; i >= 0; i--) {
			const tokens = this.estimateTokens(prompts[i]);
			if (currentTokens + tokens <= this.maxContextTokens) {
				approvedPrompts.unshift(prompts[i]); // Keep at original position
				currentTokens += tokens;
			} else {
				console.warn(`ContextManager: Token budget reached (${currentTokens} / ${this.maxContextTokens}). Dropping older conversation chunks.`);
				break; // Budget filled
			}
		}

		return approvedPrompts;
	}
}
