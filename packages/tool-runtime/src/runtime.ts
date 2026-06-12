import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { TestRunnerService, ITestResult } from '../../test-runner/src/runner';
import { ExecutionSandbox } from '../../execution-engine/src/sandbox';

export interface IWorkspacePermissions {
	workspace_read: boolean;
	workspace_write: boolean;
	shell_execute: boolean;
	git_commit: boolean;
	internet_access: boolean;
}

export interface IToolResult {
	success: boolean;
	output: string;
	error?: string;
}

export class ToolRuntime {
	private permissions: IWorkspacePermissions = {
		workspace_read: true,
		workspace_write: true,
		shell_execute: true,
		git_commit: true,
		internet_access: true
	};

	private testRunner: TestRunnerService;
	private sandbox: ExecutionSandbox;

	constructor(
		private readonly workspaceDir: string,
		initialPermissions?: Partial<IWorkspacePermissions>,
		executeTerminalCommand?: (binary: string, args: string[]) => Promise<{ exitCode: number; stdout: string; stderr: string }>
	) {
		if (initialPermissions) {
			this.permissions = { ...this.permissions, ...initialPermissions };
		}
		this.testRunner = new TestRunnerService(workspaceDir, executeTerminalCommand);
		this.sandbox = new ExecutionSandbox(workspaceDir, executeTerminalCommand);
	}

	public updatePermissions(perms: Partial<IWorkspacePermissions>): void {
		this.permissions = { ...this.permissions, ...perms };
	}

	private verifyPermission(type: keyof IWorkspacePermissions): void {
		if (!this.permissions[type]) {
			throw new Error(`Permission Denied: Agent does not have permission to execute action of type [${String(type)}]. Please enable it in Settings.`);
		}
	}

	// === READ FILE TOOL ===

	public async readFile(relativeFilePath: string): Promise<IToolResult> {
		try {
			this.verifyPermission('workspace_read');
			const fullPath = path.join(this.workspaceDir, relativeFilePath);
			if (!fs.existsSync(fullPath)) {
				return { success: false, output: '', error: `File not found: ${relativeFilePath}` };
			}
			const content = fs.readFileSync(fullPath, 'utf8');
			return { success: true, output: content };
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	// === WRITE FILE TOOL ===

	public async writeFile(relativeFilePath: string, content: string): Promise<IToolResult> {
		try {
			this.verifyPermission('workspace_write');
			const fullPath = path.join(this.workspaceDir, relativeFilePath);
			const dir = path.dirname(fullPath);
			if (!fs.existsSync(dir)) {
				fs.mkdirSync(dir, { recursive: true });
			}
			fs.writeFileSync(fullPath, content, 'utf8');
			return { success: true, output: `Successfully wrote file: ${relativeFilePath} (${Buffer.byteLength(content)} bytes)` };
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	// === EDIT FILE TOOL — multi-strategy LLM output extractor ===

	public async editFileDiff(relativeFilePath: string, llmResponse: string): Promise<IToolResult> {
		try {
			this.verifyPermission('workspace_write');
			const fullPath = path.join(this.workspaceDir, relativeFilePath);
			// Ensure file exists
			if (!fs.existsSync(fullPath)) {
				const dir = path.dirname(fullPath);
				if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); }
				fs.writeFileSync(fullPath, '# todo\n', 'utf8');
			}

			const fileContent = fs.readFileSync(fullPath, 'utf8');
			const code = this._extractCode(llmResponse, fileContent);

			if (!code) {
				return { success: false, output: '', error: `Could not extract any Python code from LLM response:\n${llmResponse.substring(0, 300)}` };
			}

			fs.writeFileSync(fullPath, code + '\n', 'utf8');
			return { success: true, output: `Wrote code to ${relativeFilePath} (${code.split('\n').length} lines)` };

		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	private _extractCode(raw: string, existingContent: string): string | null {
		// Strip <think>...</think> blocks (qwen3 thinking tokens)
		let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

		const srMatch = text.match(/<<<<<<< SEARCH[ \t]*\r?\n([\s\S]*?)=======[ \t]*\r?\n([\s\S]*?)>>>>>>> REPLACE[ \t]*/);
		if (srMatch) {
			const searchBlock = srMatch[1].trim();
			const replaceBlock = srMatch[2].trim();

			// If searchBlock is '# todo' or if the existing file is just the stub/empty, overwrite the whole thing
			const normalizedExisting = existingContent.trim();
			if (searchBlock === '# todo' || normalizedExisting === '# todo' || normalizedExisting === '') {
				return replaceBlock;
			}

			// Normalize newlines for comparisons
			const normExisting = existingContent.replace(/\r\n/g, '\n');
			const normSearch = searchBlock.replace(/\r\n/g, '\n');

			if (normSearch && normExisting.includes(normSearch)) {
				return normExisting.replace(normSearch, replaceBlock);
			}

			// Fallback: if SEARCH was not found in existingContent, check if the REPLACE block looks like a full file.
			// Smaller LLMs might output a SEARCH block that is slightly off. If the REPLACE block looks like a complete
			// python script, we can just replace the whole file content.
			if (replaceBlock.includes('def ') || replaceBlock.includes('class ') || replaceBlock.includes('import ') || replaceBlock.includes('print(') || replaceBlock.split('\n').length > 5) {
				return replaceBlock;
			}
		}

		// ── Strategy 2: ```python fenced block ───────────────────────────────────
		const pyFence = text.match(/```python\s*\n([\s\S]*?)```/);
		if (pyFence) {
			const code = pyFence[1].trim();
			if (code.length > 5) return code;
		}

		// ── Strategy 3: Any ``` fenced block ─────────────────────────────────────
		const anyFence = text.match(/```\w*\s*\n([\s\S]*?)```/);
		if (anyFence) {
			const code = anyFence[1].trim();
			if (this._looksLikePython(code)) return code;
		}

		// ── Strategy 4: Find where Python code starts in the response ─────────────
		const pythonStart = this._findPythonStart(text);
		if (pythonStart !== null) {
			const code = text.slice(pythonStart).trim();
			if (code.length > 10) return code;
		}

		// ── Strategy 5: Strip all non-code lines from the top ────────────────────
		const lines = text.split('\n');
		const codeLines = this._dropLeadingNarrative(lines);
		if (codeLines.length > 2 && this._looksLikePython(codeLines.join('\n'))) {
			return codeLines.join('\n').trim();
		}

		return null;
	}

	private _looksLikePython(text: string): boolean {
		return /def |class |import |print\(|if __name__|return |for |while |#/.test(text);
	}

	private _findPythonStart(text: string): number | null {
		const patterns = [
			/^(def |class |import |from |if __name__|#)/m,
			/^(print\(|for |while |async def )/m,
		];
		for (const p of patterns) {
			const m = text.match(p);
			if (m && m.index !== undefined) return m.index;
		}
		return null;
	}

	private _dropLeadingNarrative(lines: string[]): string[] {
		// Skip lines that look like prose/explanations until we hit code
		const codeLinePattern = /^(def |class |import |from |#|    |if |for |while |print|return |async |@)/;
		let start = 0;
		for (let i = 0; i < lines.length; i++) {
			if (codeLinePattern.test(lines[i])) { start = i; break; }
		}
		return lines.slice(start);
	}

	// === SEARCH WORKSPACE TOOL (Ripgrep standard fallback) ===

	public async searchWorkspace(query: string): Promise<IToolResult> {
		try {
			this.verifyPermission('workspace_read');
			const results: string[] = [];

			const walk = (dir: string) => {
				const files = fs.readdirSync(dir);
				for (const f of files) {
					const fullPath = path.join(dir, f);
					const stat = fs.statSync(fullPath);
					if (stat.isDirectory()) {
						if (f === 'node_modules' || f === '.git' || f === '.agentide_venv') continue;
						walk(fullPath);
					} else if (f.endsWith('.py') || f.endsWith('.js') || f.endsWith('.ts') || f.endsWith('.txt') || f.endsWith('.md')) {
						const content = fs.readFileSync(fullPath, 'utf8');
						if (content.includes(query)) {
							results.push(path.relative(this.workspaceDir, fullPath));
						}
					}
				}
			};

			walk(this.workspaceDir);
			return { 
				success: true, 
				output: results.length > 0 
					? `Found occurrences in: \n- ${results.join('\n- ')}` 
					: 'No matches found.' 
			};
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	// === RUN TESTS TOOL ===

	public async runTests(testCommand?: string): Promise<IToolResult> {
		try {
			this.verifyPermission('shell_execute');
			const testRes = await this.testRunner.runTests(testCommand);
			return {
				success: testRes.success,
				output: `Tests Execution Result:\nPassed: ${testRes.passed}/${testRes.totalTests}\nFailed: ${testRes.failed}\nDuration: ${testRes.durationMs}ms\n\nFull Output:\n${testRes.rawOutput}`,
				error: testRes.errorSummary
			};
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	// === RUN SHELL COMMAND TOOL ===

	public async runCommand(command: string, args: string[] = []): Promise<IToolResult> {
		try {
			this.verifyPermission('shell_execute');
			// Delegate subprocess execute to Sandbox
			const res = await this.sandbox.runNodeCode(command, args);
			return {
				success: res.exitCode === 0,
				output: `Command [${command} ${args.join(' ')}] exited with code: ${res.exitCode}\n\nSTDOUT:\n${res.stdout}\n\nSTDERR:\n${res.stderr}`
			};
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	// === GIT COMMAND TOOLS ===

	public async gitDiff(): Promise<IToolResult> {
		try {
			this.verifyPermission('git_commit');
			const diff = execSync('git diff', { cwd: this.workspaceDir }).toString();
			return { success: true, output: diff || 'No active local git changes.' };
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}

	public async gitCommit(message: string): Promise<IToolResult> {
		try {
			this.verifyPermission('git_commit');
			execSync('git add .', { cwd: this.workspaceDir });
			const out = execSync(`git commit -m "${message}"`, { cwd: this.workspaceDir }).toString();
			return { success: true, output: out };
		} catch (e: any) {
			return { success: false, output: '', error: e.message };
		}
	}
}
