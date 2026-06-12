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
exports.MemoryDatabase = void 0;
const sqlite3 = __importStar(require("sqlite3"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
class MemoryDatabase {
    dbPath;
    db;
    constructor(dbPath) {
        this.dbPath = dbPath;
        const dir = path.dirname(dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    }
    initialize() {
        return new Promise((resolve, reject) => {
            this.db = new sqlite3.Database(this.dbPath, (err) => {
                if (err)
                    return reject(err);
                this.db.serialize(() => {
                    // 1. Episodic Memory (Successful repair attempts)
                    this.db.run(`
						CREATE TABLE IF NOT EXISTS episodic_memory (
							id INTEGER PRIMARY KEY AUTOINCREMENT,
							task_type TEXT,
							error_pattern TEXT,
							successful_fix TEXT,
							success_score REAL,
							iterations_count INTEGER,
							timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
						)
					`);
                    // 2. Semantic Memory (Code snippets and facts) with FTS5 search capability
                    this.db.run(`
						CREATE TABLE IF NOT EXISTS semantic_memory (
							id INTEGER PRIMARY KEY AUTOINCREMENT,
							category TEXT,
							key TEXT UNIQUE,
							content TEXT,
							metadata TEXT,
							timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
						)
					`);
                    // Create FTS5 Virtual Table for semantic search
                    this.db.run(`
						CREATE VIRTUAL TABLE IF NOT EXISTS semantic_search_idx USING fts5(
							key,
							content,
							category,
							tokenize="porterunicode61"
						)
					`, (err2) => {
                        // Safe if FTS5 not supported, fall back
                    });
                    // 3. Project Configuration Memory
                    this.db.run(`
						CREATE TABLE IF NOT EXISTS project_memory (
							key TEXT PRIMARY KEY,
							value TEXT,
							updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
						)
					`);
                    resolve();
                });
            });
        });
    }
    // === EPISODIC MEMORY METHODS ===
    saveEpisode(episode) {
        return new Promise((resolve, reject) => {
            const query = `
				INSERT INTO episodic_memory (task_type, error_pattern, successful_fix, success_score, iterations_count)
				VALUES (?, ?, ?, ?, ?)
			`;
            this.db.run(query, [
                episode.taskType,
                episode.errorPattern,
                episode.successfulFix,
                episode.successScore,
                episode.iterationsCount
            ], (err) => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    }
    findSimilarEpisodes(errorText) {
        return new Promise((resolve, reject) => {
            // Find episodes where error_pattern contains similar words/phrases
            // Simple sub-string lookup in SQLite for offline portability
            const words = errorText.split(/\s+/).filter(w => w.length > 4).slice(0, 5);
            if (words.length === 0) {
                return resolve([]);
            }
            const likeClauses = words.map(() => 'error_pattern LIKE ?').join(' OR ');
            const query = `
				SELECT * FROM episodic_memory 
				WHERE ${likeClauses} 
				ORDER BY success_score DESC, iterations_count ASC 
				LIMIT 3
			`;
            const params = words.map(w => `%${w}%`);
            this.db.all(query, params, (err, rows) => {
                if (err)
                    return reject(err);
                const results = rows.map(r => ({
                    id: r.id,
                    taskType: r.task_type,
                    errorPattern: r.error_pattern,
                    successfulFix: r.successful_fix,
                    successScore: r.success_score,
                    iterationsCount: r.iterations_count,
                    timestamp: r.timestamp
                }));
                resolve(results);
            });
        });
    }
    // === SEMANTIC MEMORY METHODS ===
    saveSemanticRecord(record) {
        return new Promise((resolve, reject) => {
            this.db.serialize(() => {
                this.db.run(`
					INSERT OR REPLACE INTO semantic_memory (category, key, content, metadata)
					VALUES (?, ?, ?, ?)
				`, [record.category, record.key, record.content, record.metadata || ''], (err) => {
                    if (err)
                        return reject(err);
                    // Sync to FTS5 index
                    this.db.run(`
						INSERT OR REPLACE INTO semantic_search_idx (key, content, category)
						VALUES (?, ?, ?)
					`, [record.key, record.content, record.category], (err2) => {
                        resolve();
                    });
                });
            });
        });
    }
    searchSemantic(queryText) {
        return new Promise((resolve, reject) => {
            // Query via standard SQLite FTS5 index first
            this.db.all(`
				SELECT key, content, category FROM semantic_search_idx 
				WHERE semantic_search_idx MATCH ? 
				LIMIT 5
			`, [queryText], (err, rows) => {
                if (!err && rows && rows.length > 0) {
                    return resolve(rows.map(r => ({
                        key: r.key,
                        content: r.content,
                        category: r.category
                    })));
                }
                // Fallback to standard LIKE queries if matching fails or is empty
                const words = queryText.split(/\s+/).filter(w => w.length > 3).slice(0, 4);
                if (words.length === 0)
                    return resolve([]);
                const clauses = words.map(() => 'content LIKE ?').join(' OR ');
                this.db.all(`
					SELECT category, key, content, metadata FROM semantic_memory 
					WHERE ${clauses} 
					LIMIT 5
				`, words.map(w => `%${w}%`), (err2, rows2) => {
                    if (err2)
                        return reject(err2);
                    resolve(rows2 ? rows2.map(r => ({
                        category: r.category,
                        key: r.key,
                        content: r.content,
                        metadata: r.metadata
                    })) : []);
                });
            });
        });
    }
    // === PROJECT CONFIGURATION METHODS ===
    saveProjectConfig(key, value) {
        return new Promise((resolve, reject) => {
            const query = `
				INSERT OR REPLACE INTO project_memory (key, value, updated_at)
				VALUES (?, ?, CURRENT_TIMESTAMP)
			`;
            this.db.run(query, [key, value], (err) => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    }
    getProjectConfig(key) {
        return new Promise((resolve, reject) => {
            this.db.get(`SELECT value FROM project_memory WHERE key = ?`, [key], (err, row) => {
                if (err)
                    return reject(err);
                resolve(row ? row.value : null);
            });
        });
    }
    close() {
        return new Promise((resolve, reject) => {
            if (this.db) {
                this.db.close((err) => {
                    if (err)
                        reject(err);
                    else
                        resolve();
                });
            }
            else {
                resolve();
            }
        });
    }
}
exports.MemoryDatabase = MemoryDatabase;
//# sourceMappingURL=database.js.map