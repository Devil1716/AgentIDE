/*---------------------------------------------------------------------------------------------
 *  AgentIDE — Execution Service Implementation
 *
 *  Manages the isolated code sandbox for Python and Node.js execution.
 *  Wraps the execution-engine package and surfaces results to the workbench
 *  via IExecutionService events.
 *---------------------------------------------------------------------------------------------*/

import { IExecutionRequest, IExecutionService, IExecutionResult, IWorkspacePermissions } from '../../../platform/execution/common/execution.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../base/common/event.js';

declare const require: any;

export class ExecutionService extends Disposable implements IExecutionService {
	declare readonly _serviceBrand: undefined;

	private readonly _onDidChangePermissions = this._register(new Emitter<IWorkspacePermissions>());
	readonly onDidChangePermissions: Event<IWorkspacePermissions> = this._onDidChangePermissions.event;

	private _permissions: IWorkspacePermissions = {
		workspace_read: true,
		workspace_write: true,
		shell_execute: false,
		git_commit: true,
		internet_access: false
	};

	private _sandbox: any;

	constructor() {
		super();
		this._initSandbox();
	}

	private _initSandbox(): void {
		try {
			const { ExecutionSandbox } = require('../../../../../../../packages/execution-engine/src/sandbox');
			this._sandbox = new ExecutionSandbox(process.cwd?.() ?? '.');
		} catch {
			this._sandbox = null;
		}
	}

	async updatePermissions(perms: Partial<IWorkspacePermissions>): Promise<void> {
		this._permissions = { ...this._permissions, ...perms };
		this._onDidChangePermissions.fire({ ...this._permissions });
	}

	async getPermissions(): Promise<IWorkspacePermissions> {
		return { ...this._permissions };
	}

	async executeCommand(request: IExecutionRequest): Promise<IExecutionResult> {
		if (!this._permissions.shell_execute) {
			return {
				exitCode: 1,
				stdout: '',
				stderr: '[ExecutionService] Shell execution is disabled. Enable shell permission in the Agent panel.',
				runtimeMs: 0
			};
		}

		if (!this._sandbox) {
			return {
				exitCode: 1,
				stdout: '',
				stderr: '[ExecutionService] Sandbox not available in current environment.',
				runtimeMs: 0
			};
		}

		const start = Date.now();
		try {
			const result = await this._sandbox.runCommand?.(request.command, request.args, request.cwd, request.timeoutMs);
			return {
				exitCode: result?.exitCode ?? 0,
				stdout: result?.stdout ?? '',
				stderr: result?.stderr ?? '',
				runtimeMs: result?.runtimeMs ?? Date.now() - start
			};
		} catch (e: any) {
			return {
				exitCode: -1,
				stdout: '',
				stderr: e.message,
				runtimeMs: Date.now() - start
			};
		}
	}

	async requestUserPermission(_action: string, _detail: string): Promise<boolean> {
		return this._permissions.shell_execute;
	}

	async runCode(code: string, language: 'python' | 'node'): Promise<IExecutionResult> {
		if (!this._permissions.shell_execute) {
			return {
				exitCode: 1,
				stdout: '',
				stderr: '[ExecutionService] Shell execution is disabled. Enable "Shell Sandbox" permission in the Agent panel.',
				runtimeMs: 0
			};
		}

		if (!this._sandbox) {
			return {
				exitCode: 1,
				stdout: '',
				stderr: '[ExecutionService] Sandbox not available in current environment.',
				runtimeMs: 0
			};
		}

		try {
			const result = language === 'python'
				? await this._sandbox.runPython(code)
				: await this._sandbox.runNode(code);

			const execResult: IExecutionResult = {
				exitCode: result.exitCode,
				stdout:   result.stdout,
				stderr:   result.stderr,
				runtimeMs: result.runtimeMs
			};

			return execResult;
		} catch (e: any) {
			const errorResult: IExecutionResult = {
				exitCode: -1,
				stdout: '',
				stderr: e.message,
				runtimeMs: 0
			};
			return errorResult;
		}
	}

	async runFile(filePath: string): Promise<IExecutionResult> {
		if (!this._sandbox) {
			return { exitCode: 1, stdout: '', stderr: 'Sandbox unavailable', runtimeMs: 0 };
		}
		try {
			const result = await this._sandbox.runFile(filePath);
			const execResult: IExecutionResult = {
				exitCode: result.exitCode,
				stdout:   result.stdout,
				stderr:   result.stderr,
				runtimeMs: result.runtimeMs
			};
			return execResult;
		} catch (e: any) {
			return { exitCode: -1, stdout: '', stderr: e.message, runtimeMs: 0 };
		}
	}
}
