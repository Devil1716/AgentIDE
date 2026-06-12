import * as http from 'http';
import * as path from 'path';
import { AgentCoordinator } from './coordinator';
import { IWorkspacePermissions } from '../../tool-runtime/src/runtime';
import { IPermissionState } from './types';
import {
	IProposalEvent,
	IToolCallEvent,
	IDebugStartEvent,
	IBudgetExceededEvent,
	IModelUnavailableEvent,
	IContextWarningEvent,
	IApplyErrorEvent,
	IStatusEvent,
	ITraceEvent,
	IIterationEvent,
	ITerminalExecuteEvent,
	ITerminalDataEvent,
	ITerminalExitEvent,
	IFinishedEvent,
	ICancelledEvent,
	IErrorEvent
} from './types';

export class AgentDaemon {
	private server!: http.Server;
	private coordinator!: AgentCoordinator;
	private currentStatus: any = {};
	private sseClients: http.ServerResponse[] = [];
	private pendingTerminalCommands = new Map<string, { resolve: (val: any) => void; reject: (err: any) => void }>();

	constructor(
		private readonly port: number = 49000,
		private readonly workspaceDir: string,
		private readonly dbPath: string
	) {
		this.coordinator = new AgentCoordinator(
			workspaceDir,
			dbPath,
			(status) => {
				this.currentStatus = status;
				this.broadcast('status', status);
			},
			(trace) => this.broadcast('trace', trace),
			(iter) => this.broadcast('iteration', iter),
			(binary, args) => this.executeTerminalCommandOnClient(binary, args)
		);
	}

	private executeTerminalCommandOnClient(binary: string, args: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }> {
		return new Promise((resolve) => {
			const id = 'cmd_' + Math.random().toString(36).substr(2, 9);
			
			// Broadcast execution start to client so it can open the Pseudoterminal
			this.broadcast('terminal_execute', { id, binary, args });

			const start = Date.now();
			let stdout = '';
			let stderr = '';
			
			const { spawn } = require('child_process');
			const child = spawn(binary, args, {
				cwd: this.workspaceDir,
				env: {
					...process.env,
					NODE_ENV: 'sandbox',
					PYTHONUNBUFFERED: '1',
					PATH: process.env['PATH']
				},
				shell: process.platform === 'win32'
			});

			child.stdout.on('data', (data: any) => {
				const str = data.toString();
				stdout += str;
				// Stream output data in real-time to the client
				this.broadcast('terminal_data', { id, data: str });
			});

			child.stderr.on('data', (data: any) => {
				const str = data.toString();
				stderr += str;
				// Stream stderr data in real-time to the client
				this.broadcast('terminal_data', { id, data: str });
			});

			child.on('close', (exitCode: any) => {
				const code = exitCode ?? -1;
				// Stream exit event in real-time to the client
				this.broadcast('terminal_exit', { id, exitCode: code });
				resolve({
					exitCode: code,
					stdout,
					stderr
				});
			});

			child.on('error', (err: any) => {
				const errMsg = err.message + '\n';
				stderr += errMsg;
				this.broadcast('terminal_data', { id, data: errMsg });
				this.broadcast('terminal_exit', { id, exitCode: -1 });
				resolve({
					exitCode: -1,
					stdout,
					stderr
				});
			});
		});
	}

	public async start(): Promise<void> {
		await this.coordinator.initialize();

		this.server = http.createServer((req, res) => {
			res.setHeader('Access-Control-Allow-Origin', '*');
			res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
			res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

			if (req.method === 'OPTIONS') {
				res.writeHead(204);
				res.end();
				return;
			}

			if (req.url === '/events' && req.method === 'GET') {
				res.writeHead(200, {
					'Content-Type': 'text/event-stream',
					'Cache-Control': 'no-cache',
					'Connection': 'keep-alive'
				});
				this.sseClients.push(res);
				res.write(`data: ${JSON.stringify({ type: 'status', data: this.currentStatus })}\n\n`);
				req.on('close', () => {
					this.sseClients = this.sseClients.filter(client => client !== res);
				});
				return;
			}

			if (req.url === '/start' && req.method === 'POST') {
				let body = '';
				req.on('data', chunk => body += chunk.toString());
				req.on('end', () => {
					try {
						const reqData = JSON.parse(body);
						if (reqData.permissions) {
							this.coordinator.updatePermissions(reqData.permissions);
						}
						if (reqData.model) {
							this.coordinator.updateModel(reqData.model);
						}
						this.coordinator.executeGoal(reqData.goal, reqData.targetFile || 'app.py', reqData.maxIterations || 10)
							.then((success) => this.broadcast('finished', { success }))
							.catch((err) => this.sendError(`Coordinator exception: ${err.message}`));
						res.writeHead(200);
						res.end(JSON.stringify({ success: true }));
					} catch (e: any) {
						res.writeHead(400);
						res.end(JSON.stringify({ error: e.message }));
					}
				});
				return;
			}

			if (req.url === '/cancel' && req.method === 'POST') {
				this.coordinator.cancel();
				this.broadcast('cancelled', {});
				res.writeHead(200);
				res.end(JSON.stringify({ success: true }));
				return;
			}

			if (req.url === '/permissions' && req.method === 'POST') {
				let body = '';
				req.on('data', chunk => body += chunk.toString());
				req.on('end', () => {
					try {
						const reqData = JSON.parse(body);
						// Map IPermissionState to IWorkspacePermissions
						const workspacePermissions = this.mapPermissionStateToWorkspacePermissions(reqData);
						this.coordinator.updatePermissions(workspacePermissions);
						res.writeHead(200);
						res.end(JSON.stringify({ success: true }));
					} catch (e: any) {
						res.writeHead(400);
						res.end(JSON.stringify({ success: false, error: e.message }));
					}
				});
				return;
			}

			if (req.url === '/terminal_result' && req.method === 'POST') {
				let body = '';
				req.on('data', chunk => body += chunk.toString());
				req.on('end', () => {
					try {
						const reqData = JSON.parse(body);
						const pending = this.pendingTerminalCommands.get(reqData.id);
						if (pending) {
							this.pendingTerminalCommands.delete(reqData.id);
							pending.resolve({
								exitCode: reqData.exitCode,
								stdout: reqData.stdout,
								stderr: reqData.stderr
							});
						}
						res.writeHead(200);
						res.end(JSON.stringify({ success: true }));
					} catch (e: any) {
						res.writeHead(400);
						res.end(JSON.stringify({ error: e.message }));
					}
				});
				return;
			}

			res.writeHead(404);
			res.end();
		});

		this.server.listen(this.port, () => {
			console.log(`AgentIDE Daemon running on http://localhost:${this.port}`);
		});
	}

	private broadcast(type: string, data: any): void {
		const payload = `data: ${JSON.stringify({ type, data })}\n\n`;
		for (const client of this.sseClients) {
			client.write(payload);
		}
	}

	/**
	 * Typed event emission methods for new SSE event types
	 */

	/**
	 * Emit a proposal event before applying a Change_Proposal to disk
	 * Requirements: 2.1, 2.4
	 */
	public emitProposal(event: IProposalEvent): void {
		this.broadcast('proposal', event);
	}

	/**
	 * Emit a tool call event when AgentCoordinator invokes a tool
	 * Requirements: 3.1
	 */
	public emitToolCall(event: IToolCallEvent): void {
		this.broadcast('tool_call', event);
	}

	/**
	 * Emit a debug start event when entering the Debugger phase
	 * Requirements: 5.3
	 */
	public emitDebugStart(event: IDebugStartEvent): void {
		this.broadcast('debug_start', event);
	}

	/**
	 * Emit a budget exceeded event when iteration limit is reached
	 * Requirements: 5.6
	 */
	public emitBudgetExceeded(event: IBudgetExceededEvent): void {
		this.broadcast('budget_exceeded', event);
	}

	/**
	 * Emit a model unavailable event when selected model fails to respond
	 * Requirements: 9.6
	 */
	public emitModelUnavailable(event: IModelUnavailableEvent): void {
		this.broadcast('model_unavailable', event);
	}

	/**
	 * Emit a context warning event when workspace search fails
	 * Requirements: 6.6
	 */
	public emitContextWarning(event: IContextWarningEvent): void {
		this.broadcast('context_warning', event);
	}

	/**
	 * Emit an apply error event when disk write fails for a Change_Proposal
	 * Requirements: 2.4
	 */
	public emitApplyError(event: IApplyErrorEvent): void {
		this.broadcast('apply_error', event);
	}

	private sendError(msg: string): void {
		this.broadcast('error', { message: msg });
	}

	private mapPermissionStateToWorkspacePermissions(state: Partial<IPermissionState>): Partial<IWorkspacePermissions> {
		const perms: Partial<IWorkspacePermissions> = {};
		if (state.applyFileEdits !== undefined) {
			perms.workspace_write = state.applyFileEdits;
		}
		if (state.runTerminalCommands !== undefined) {
			perms.shell_execute = state.runTerminalCommands;
		}
		if (state.callExternalAPIs !== undefined) {
			perms.internet_access = state.callExternalAPIs;
		}
		perms.workspace_read = true;
		perms.git_commit = true;
		return perms;
	}

	public stop(): Promise<void> {
		return new Promise((resolve) => {
			for (const client of this.sseClients) {
				client.end();
			}
			if (this.server) {
				this.server.close(() => resolve());
			} else {
				resolve();
			}
		});
	}
}

if (require.main === module) {
	const workspace = process.argv[2] || process.cwd();
	const dbDir = path.join(workspace, '.workspace', 'agentide', 'db');
	const daemon = new AgentDaemon(49000, workspace, dbDir);
	daemon.start().catch((err) => {
		console.error('Fatal Daemon Startup Error:', err);
	});
}


