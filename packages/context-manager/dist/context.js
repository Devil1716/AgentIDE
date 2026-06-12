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
exports.ContextManager = void 0;
const path = __importStar(require("path"));
class ContextManager {
    maxTokens;
    maxContextTokens = 8192; // Typical standard local LLM context limit
    constructor(maxTokens = 8192) {
        this.maxTokens = maxTokens;
        this.maxContextTokens = maxTokens;
    }
    // === CHUNKING ===
    chunkFile(filePath, fileContent) {
        const ext = path.extname(filePath);
        const lines = fileContent.split('\n');
        const chunks = [];
        // For Python/JS/TS, we can chunk based on class and function definitions (simple AST regex)
        if (ext === '.py' || ext === '.js' || ext === '.ts' || ext === '.tsx') {
            let currentChunkLines = [];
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
                }
                else {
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
        }
        else {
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
    compressContext(fileContent) {
        const lines = fileContent.split('\n');
        const compressedLines = [];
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
            }
            else {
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
    estimateTokens(text) {
        // A fast local approximation: ~4 characters per token
        return Math.round(text.length / 4.0);
    }
    enforceBudget(prompts, systemPrompt = '') {
        const systemTokens = this.estimateTokens(systemPrompt);
        let currentTokens = systemTokens;
        const approvedPrompts = [];
        // Start checking from the most recent prompt (end of array) backwards (sliding window)
        for (let i = prompts.length - 1; i >= 0; i--) {
            const tokens = this.estimateTokens(prompts[i]);
            if (currentTokens + tokens <= this.maxContextTokens) {
                approvedPrompts.unshift(prompts[i]); // Keep at original position
                currentTokens += tokens;
            }
            else {
                console.warn(`ContextManager: Token budget reached (${currentTokens} / ${this.maxContextTokens}). Dropping older conversation chunks.`);
                break; // Budget filled
            }
        }
        return approvedPrompts;
    }
}
exports.ContextManager = ContextManager;
//# sourceMappingURL=context.js.map