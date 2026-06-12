/*---------------------------------------------------------------------------------------------
 *  AgentIDE — VS Code Platform Service Implementation: AgentService
 *
 *  This is the concrete workbench-layer implementation of IAgentService.
 *  It lives in the VS Code fork's platform layer and bridges the workbench
 *  (renderer process) to the agent-core daemon (Node.js child process) over
 *  a local TCP socket on port 49000.
 *
 *  Registration:
 *    registerSingleton(IAgentService, AgentService, InstantiationType.Eager)
 *  in  src/vs/workbench/services/agentide/agentService.contribution.ts
 *---------------------------------------------------------------------------------------------*/

import { IAgentService, IAgentStatus, IAgentTaskRequest } from '../../../platform/agent/common/agent.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../base/common/event.js';
import { IConfigurationService } from '../../../platform/configuration/common/configuration.js';
import { ITracesService } from '../../../platform/traces/common/traces.js';
import { ITerminalService } from '../../contrib/terminal/browser/terminal.js';

export class AgentService extends Disposable implements IAgentService {
	declare readonly _serviceBrand: undefined;

	private readonly _onDidChangeStatus = this._register(new Emitter<IAgentStatus>());
	readonly onDidChangeStatus: Event<IAgentStatus> = this._onDidChangeStatus.event;

	private _status: IAgentStatus = {
		state: 'idle',
		iterationsUsed: 0,
		maxIterations: 10,
		runtimeUsedMs: 0,
		maxRuntimeMs: 300_000
	};

	private _connected = false;
	private _reconnectTimer: any = null;
	private _eventSource: EventSource | null = null;
	private _taskResolve: ((taskId: string) => void) | null = null;
	private readonly _daemonUrl = 'http://localhost:49000';
	private readonly _activePtyEmitters = new Map<string, {
		onData: Emitter<string>;
		onExit: Emitter<number>;
	}>();

	constructor(
		@IConfigurationService configurationService: IConfigurationService,
		@ITracesService private readonly tracesService: ITracesService,
		@ITerminalService private readonly terminalService: ITerminalService
	) {
		super();
		void configurationService;
		this._connectToDaemon();
	}

	async startTask(request: IAgentTaskRequest): Promise<string> {
		return new Promise<string>((resolve, reject) => {
			this._taskResolve = resolve;

			const payload = {
				goal: request.goal,
				targetFile: 'app.py',
				maxIterations: request.maxIterations ?? 10,
				permissions: request.permissions
			};

			fetch(`${this._daemonUrl}/start`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			}).catch(e => {
				console.error('[AgentService] Failed to start task', e);
				reject(e);
			});

			setTimeout(() => {
				if (this._taskResolve) {
					reject(new Error('Task start timed out'));
					this._taskResolve = null;
				}
			}, 30_000);
		});
	}

	async togglePause(taskId: string): Promise<void> {
		fetch(`${this._daemonUrl}/pause`, { method: 'POST', body: JSON.stringify({ taskId }) }).catch(() => {});
	}

	async cancelTask(taskId: string): Promise<void> {
		fetch(`${this._daemonUrl}/cancel`, { method: 'POST', body: JSON.stringify({ taskId }) }).catch(() => {});
	}

	async getStatus(): Promise<IAgentStatus> {
		return { ...this._status };
	}

	async isDaemonConnected(): Promise<boolean> {
		return this._connected;
	}

	private _connectToDaemon(): void {
		try {
			this._eventSource = new EventSource(`${this._daemonUrl}/events`);

			this._eventSource.onopen = () => {
				console.log('[AgentService] Connected to daemon via SSE on :49000');
				this._connected = true;
			};

			this._eventSource.onmessage = (event) => {
				try {
					const packet = JSON.parse(event.data);
					this._handlePacket(packet);
				} catch (e) {
					console.warn('[AgentService] Invalid SSE packet', e);
				}
			};

			this._eventSource.onerror = () => {
				if (this._connected) {
					console.warn('[AgentService] Daemon SSE connection lost. Reconnecting in 3s…');
				}
				this._connected = false;
				this._eventSource?.close();
				this._scheduleReconnect();
			};
		} catch (e) {
			console.warn('[AgentService] EventSource not available or failed.');
		}
	}

	private _scheduleReconnect(): void {
		if (this._reconnectTimer) return;
		this._reconnectTimer = setTimeout(() => {
			this._reconnectTimer = null;
			this._connectToDaemon();
		}, 3000);
	}

	private _handlePacket(packet: { type: string; data: any }): void {
		switch (packet.type) {
			case 'status': {
				const d = packet.data;
				this._status = {
					state: d.state ?? 'idle',
					currentStep: d.currentStep,
					iterationsUsed: d.iterationsUsed ?? 0,
					maxIterations: d.maxIterations ?? 10,
					runtimeUsedMs: d.runtimeUsedMs ?? 0,
					maxRuntimeMs: d.maxRuntimeMs ?? 300_000
				};
				this._onDidChangeStatus.fire({ ...this._status });
				break;
			}
			case 'trace':
				this.tracesService.recordTrace(this._status.activeTaskId ?? 'current', packet.data);
				break;
			case 'iteration':
				this.tracesService.recordIteration(this._status.activeTaskId ?? 'current', packet.data);
				break;
			case 'finished': {
				const taskId = 'task_' + Date.now();
				if (this._taskResolve) {
					this._taskResolve(taskId);
					this._taskResolve = null;
				}
				this._status.state = 'idle';
				this._onDidChangeStatus.fire({ ...this._status });
				break;
			}
			case 'cancelled':
				this._status.state = 'idle';
				this._onDidChangeStatus.fire({ ...this._status });
				break;
			case 'error':
				console.error('[AgentService] Daemon error:', packet.data?.message);
				break;
			case 'terminal_execute': {
				const { id, binary, args } = packet.data;
				this._executeTerminal(id, binary, args);
				break;
			}
			case 'terminal_data': {
				const { id, data } = packet.data;
				const emitter = this._activePtyEmitters.get(id);
				if (emitter) {
					const termData = data.replace(/\r?\n/g, '\r\n');
					emitter.onData.fire(termData);
				}
				break;
			}
			case 'terminal_exit': {
				const { id, exitCode } = packet.data;
				const emitter = this._activePtyEmitters.get(id);
				if (emitter) {
					emitter.onExit.fire(exitCode);
					this._activePtyEmitters.delete(id);
				}
				break;
			}
		}
	}

	private async _executeTerminal(id: string, binary: string, args: string[]): Promise<void> {
		try {
			console.log(`[AgentService] Launching pseudoterminal for command ${id}: ${binary} ${args.join(' ')}`);
			
			const binaryName = binary.split(/[\\/]/).pop() || binary;
			const commandLine = `${binaryName} ${args.join(' ')}`;

			const onDataEmitter = new Emitter<string>();
			const onExitEmitter = new Emitter<number>();
			const onProcessReadyEmitter = new Emitter<{ pid: number; cwd: string; windowsPty: undefined }>();

			this._activePtyEmitters.set(id, {
				onData: onDataEmitter,
				onExit: onExitEmitter
			});

			const pty = {
				id: 0,
				shouldPersist: false,
				onDidChangeProperty: new Emitter<any>().event,
				onProcessData: onDataEmitter.event,
				onProcessReady: onProcessReadyEmitter.event,
				onProcessExit: onExitEmitter.event,
				start: () => {
					onProcessReadyEmitter.fire({ pid: 0, cwd: '', windowsPty: undefined });
					onDataEmitter.fire(`\r\n\x1b[36m> Executing command: ${commandLine}\x1b[0m\r\n\r\n`);
					return Promise.resolve(undefined);
				},
				processBinary: (_data: string) => Promise.resolve(),
				clearBuffer: () => {},
				setUnicodeVersion: (_version: '6' | '11') => Promise.resolve(),
				getInitialCwd: () => Promise.resolve(''),
				getCwd: () => Promise.resolve(''),
				input: () => {},
				resize: () => {},
				shutdown: (_immediate: boolean) => {
					onExitEmitter.fire(-1);
					this._activePtyEmitters.delete(id);
				},
				acknowledgeDataEvent: () => {},
				refreshProperty: () => Promise.resolve(undefined as any),
				updateProperty: () => Promise.resolve()
			};

			const instance = await this.terminalService.createTerminal({
				config: {
					name: `Agent: ${binaryName}`,
					customPtyImplementation: () => pty as any
				}
			});

			this.terminalService.setActiveInstance(instance);
			await this.terminalService.revealActiveTerminal();

			onExitEmitter.event((code) => {
				onDataEmitter.fire(`\r\n\r\n\x1b[33m[Process exited with code ${code}]\x1b[0m\r\n`);
				setTimeout(() => {
					instance.dispose();
				}, 3000);
			});

		} catch (e: any) {
			console.error(`[AgentService] Failed to execute terminal command ${id}`, e);
		}
	}

	override dispose(): void {
		if (this._eventSource) {
			this._eventSource.close();
			this._eventSource = null;
		}
		clearTimeout(this._reconnectTimer);
		super.dispose();
	}
}
