import { spawn } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface ISandboxResult {
	exitCode: number;
	stdout: string;
	stderr: string;
	runtimeMs: number;
	timeoutTriggered: boolean;
}

export class ExecutionSandbox {
	constructor(
		private readonly workspaceDir: string,
		private readonly executeTerminalCommand?: (binary: string, args: string[]) => Promise<{ exitCode: number; stdout: string; stderr: string }>
	) {
		if (!fs.existsSync(workspaceDir)) {
			fs.mkdirSync(workspaceDir, { recursive: true });
		}
	}

	public async runPythonCode(scriptPath: string, args: string[] = [], timeoutMs: number = 15000): Promise<ISandboxResult> {
		// Use system Python directly — no venv overhead
		const isWin = process.platform === 'win32';
		const pythonBin = isWin ? 'python' : 'python3';
		// Resolve script path relative to workspace if not absolute
		const resolvedScript = path.isAbsolute(scriptPath)
			? scriptPath
			: path.join(this.workspaceDir, scriptPath);
		return this.executeProcess(pythonBin, [resolvedScript, ...args], timeoutMs);
	}

	public async runNodeCode(scriptPath: string, args: string[] = [], timeoutMs: number = 15000): Promise<ISandboxResult> {
		const nodeBin = process.execPath;
		const resolvedScript = path.isAbsolute(scriptPath)
			? scriptPath
			: path.join(this.workspaceDir, scriptPath);
		return this.executeProcess(nodeBin, [resolvedScript, ...args], timeoutMs);
	}

	private executeProcess(binary: string, args: string[], timeoutMs: number): Promise<ISandboxResult> {
		if (this.executeTerminalCommand) {
			const start = Date.now();
			return this.executeTerminalCommand(binary, args).then(res => ({
				exitCode: res.exitCode,
				stdout: res.stdout,
				stderr: res.stderr,
				runtimeMs: Date.now() - start,
				timeoutTriggered: false
			})).catch(err => ({
				exitCode: -1,
				stdout: '',
				stderr: err.message,
				runtimeMs: Date.now() - start,
				timeoutTriggered: false
			}));
		}

		return new Promise((resolve) => {
			const start = Date.now();
			let stdout = '';
			let stderr = '';
			let timeoutTriggered = false;

			const child = spawn(binary, args, {
				cwd: this.workspaceDir,
				env: {
					...process.env,
					PYTHONUNBUFFERED: '1',
				},
				shell: process.platform === 'win32'
			});

			const timeout = setTimeout(() => {
				timeoutTriggered = true;
				child.kill('SIGKILL');
			}, timeoutMs);

			child.stdout?.on('data', (data) => { stdout += data.toString(); });
			child.stderr?.on('data', (data) => { stderr += data.toString(); });

			child.on('close', (code) => {
				clearTimeout(timeout);
				resolve({ exitCode: code ?? -1, stdout, stderr, runtimeMs: Date.now() - start, timeoutTriggered });
			});

			child.on('error', (err) => {
				clearTimeout(timeout);
				resolve({ exitCode: -1, stdout, stderr: err.message + '\n' + stderr, runtimeMs: Date.now() - start, timeoutTriggered: false });
			});
		});
	}
}
