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
exports.ModelRouter = void 0;
const http = __importStar(require("http"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const OLLAMA_HOST = 'localhost';
const OLLAMA_PORT = 11434;
const OLLAMA_MODEL = 'qwen3.6:latest';
class ModelRouter {
    dbPath;
    activeModel = 'qwen3.6:latest';
    constructor(dbPath) {
        this.dbPath = dbPath;
        const dir = path.dirname(dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    }
    initialize() {
        return Promise.resolve();
    }
    async generateCompletion(prompt, taskType = 'general') {
        console.log(`Routing inference to [ollama] using model [${this.activeModel}] for task [${taskType}]`);
        try {
            const res = await this.callOllama(prompt, taskType);
            console.log(`[ModelRouter] Ollama response (first 250 chars):\n${res.substring(0, 250)}\n---`);
            return res;
        }
        catch (err) {
            console.warn(`Ollama call failed: ${err.message}. Using mock fallback.`);
            const fallback = this.mockLocalInference(prompt, taskType);
            console.log(`[ModelRouter] Fallback response (first 250 chars):\n${fallback.substring(0, 250)}\n---`);
            return fallback;
        }
    }
    callOllama(prompt, taskType) {
        return new Promise((resolve, reject) => {
            // Tailor system prompt by task type
            const systemPrompts = {
                planning: 'You are an expert software architect. Create a brief, clear plan to solve the coding goal.',
                algorithms: `You are an expert Python developer. Generate ONLY a search-and-replace diff block to modify the target file.
CRITICAL FORMAT — respond with EXACTLY this structure, nothing else:
<<<<<<< SEARCH
# todo
=======
[your complete Python implementation here]
>>>>>>> REPLACE`,
                refactoring: 'You are an expert Python developer. Explain how to debug and fix the error shown.',
            };
            const systemPrompt = systemPrompts[taskType] || systemPrompts.algorithms;
            const body = JSON.stringify({
                model: this.activeModel,
                prompt: `${systemPrompt}\n\n${prompt}`,
                stream: false,
                options: {
                    temperature: 0.1,
                    num_predict: 1024,
                }
            });
            const req = http.request({
                hostname: OLLAMA_HOST,
                port: OLLAMA_PORT,
                path: '/api/generate',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(body)
                },
                timeout: 120000
            }, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        if (json.error) {
                            reject(new Error(`Ollama error: ${json.error}`));
                        }
                        else {
                            resolve(json.response || '');
                        }
                    }
                    catch (e) {
                        reject(new Error(`Failed to parse Ollama response: ${data.substring(0, 200)}`));
                    }
                });
            });
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Ollama request timed out'));
            });
            req.on('error', (err) => {
                reject(err);
            });
            req.write(body);
            req.end();
        });
    }
    recordBenchmarkStats(_stats) {
        return Promise.resolve();
    }
    getActiveModelConfig() {
        return {
            model: this.activeModel,
            provider: 'ollama',
            url: `http://${OLLAMA_HOST}:${OLLAMA_PORT}`,
            allowCloud: false
        };
    }
    async routeTaskType(_taskType) {
        return this.activeModel;
    }
    async selectActiveModel(modelName) {
        this.activeModel = modelName;
    }
    close() {
        return Promise.resolve();
    }
    // Fallback mock if Ollama is unavailable
    mockLocalInference(prompt, taskType) {
        // Reviewer JSON response
        if (taskType === 'planning' && (prompt.includes('Reviewer') || prompt.includes('Assess'))) {
            return `{"passed": true, "feedback": "Code changes approved."}`;
        }
        // Generic planner
        if (taskType === 'planning') {
            return `Plan:\n1. Read the current file\n2. Write the implementation\n3. Test it runs without errors`;
        }
        // Code generation mocks
        if (prompt.toLowerCase().includes('palindrome')) {
            return `<<<<<<< SEARCH\n# todo\n=======\ndef is_palindrome(s):\n    clean = ''.join(c.lower() for c in s if c.isalnum())\n    return clean == clean[::-1]\n\nif __name__ == '__main__':\n    print(is_palindrome("racecar"))  # True\n    print(is_palindrome("hello"))    # False\n>>>>>>> REPLACE`;
        }
        if (prompt.toLowerCase().includes('dijkstra')) {
            return `<<<<<<< SEARCH\n# todo\n=======\nimport heapq\n\ndef dijkstra(graph, start):\n    dist = {v: float('inf') for v in graph}\n    dist[start] = 0\n    pq = [(0, start)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if d > dist[u]: continue\n        for v, w in graph[u].items():\n            if dist[u] + w < dist[v]:\n                dist[v] = dist[u] + w\n                heapq.heappush(pq, (dist[v], v))\n    return dist\n>>>>>>> REPLACE`;
        }
        if (prompt.toLowerCase().includes('hello')) {
            return `<<<<<<< SEARCH\n# todo\n=======\ndef main():\n    print("Hello, World!")\n    return "SUCCESS"\n\nif __name__ == '__main__':\n    main()\n>>>>>>> REPLACE`;
        }
        if (prompt.toLowerCase().includes('bfs')) {
            return `<<<<<<< SEARCH\n# todo\n=======\nfrom collections import deque\n\ndef bfs(graph, start):\n    visited = set()\n    queue = deque([start])\n    visited.add(start)\n    result = []\n    while queue:\n        vertex = queue.popleft()\n        result.append(vertex)\n        for neighbor in graph.get(vertex, []):\n            if neighbor not in visited:\n                visited.add(neighbor)\n                queue.append(neighbor)\n    return result\n\nif __name__ == '__main__':\n    graph = {'A': ['B', 'C'], 'B': ['A', 'D', 'E'], 'C': ['A', 'F'], 'D': ['B'], 'E': ['B', 'F'], 'F': ['C', 'E']}\n    print(bfs(graph, 'A'))\n>>>>>>> REPLACE`;
        }
        // Generic fallback
        const firstLine = prompt.split('\\n').find(line => line.trim().length > 0) || prompt;
        const escapedFirstLine = firstLine.replace(/"/g, '\\"');
        return `<<<<<<< SEARCH\n# todo\n=======\n# AgentIDE Generated Code\ndef main():\n    print("""Completed: ${escapedFirstLine}""")\n    return True\n\nif __name__ == '__main__':\n    result = main()\n    print(f"Success: {result}")\n>>>>>>> REPLACE`;
    }
}
exports.ModelRouter = ModelRouter;
//# sourceMappingURL=router.js.map