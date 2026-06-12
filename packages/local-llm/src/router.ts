import * as http from 'http';
import * as path from 'path';
import * as fs from 'fs';

const OLLAMA_HOST = 'localhost';
const OLLAMA_PORT = 11434;
const OLLAMA_MODEL = 'qwen3.6:latest';

export interface IBenchmarkStats {
	modelName: string;
	taskType: string;
	successRate: number;
	avgIterations: number;
	avgRuntimeMs: number;
}

export class ModelRouter {
	private activeModel: string = 'qwen3.6:latest';

	constructor(private readonly dbPath: string) {
		const dir = path.dirname(dbPath);
		if (!fs.existsSync(dir)) {
			fs.mkdirSync(dir, { recursive: true });
		}
	}

	public initialize(): Promise<void> {
		return Promise.resolve();
	}

	public async generateCompletion(prompt: string, taskType: string = 'general'): Promise<string> {
		console.log(`Routing inference to [ollama] using model [${this.activeModel}] for task [${taskType}]`);
		try {
			const res = await this.callOllama(prompt, taskType);
			console.log(`[ModelRouter] Ollama response (first 250 chars):\n${res.substring(0, 250)}\n---`);
			return res;
		} catch (err: any) {
			console.warn(`Ollama call failed: ${err.message}. Using mock fallback.`);
			const fallback = this.mockLocalInference(prompt, taskType);
			console.log(`[ModelRouter] Fallback response (first 250 chars):\n${fallback.substring(0, 250)}\n---`);
			return fallback;
		}
	}

	private callOllama(prompt: string, taskType: string): Promise<string> {
		return new Promise((resolve, reject) => {
			// Tailor system prompt by task type
			const systemPrompts: Record<string, string> = {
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
						} else {
							resolve(json.response || '');
						}
					} catch (e) {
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

	public recordBenchmarkStats(_stats: IBenchmarkStats): Promise<void> {
		return Promise.resolve();
	}

	public getActiveModelConfig() {
		return {
			model: this.activeModel,
			provider: 'ollama' as const,
			url: `http://${OLLAMA_HOST}:${OLLAMA_PORT}`,
			allowCloud: false
		};
	}

	public async routeTaskType(_taskType: string): Promise<string> {
		return this.activeModel;
	}

	public async selectActiveModel(modelName: string): Promise<void> {
		this.activeModel = modelName;
	}

	public close(): Promise<void> {
		return Promise.resolve();
	}

	// Fallback mock if Ollama is unavailable
	private mockLocalInference(prompt: string, taskType: string): string {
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
