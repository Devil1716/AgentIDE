/*---------------------------------------------------------------------------------------------
 *  AgentIDE — Traces Platform Service Implementation
 *
 *  Maintains the in-memory event log of all agent actions and fires VS Code
 *  events so any subscribed ViewPane (AgentView, IterationView) can react.
 *---------------------------------------------------------------------------------------------*/

import { ITracesService, ITraceNode, IIterationStep } from '../../../platform/traces/common/traces.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../base/common/event.js';

export class TracesService extends Disposable implements ITracesService {
	declare readonly _serviceBrand: undefined;

	private readonly _onDidAddTrace    = this._register(new Emitter<ITraceNode>());
	private readonly _onDidStartIter   = this._register(new Emitter<IIterationStep>());

	readonly onDidAddTrace:       Event<ITraceNode>      = this._onDidAddTrace.event;
	readonly onDidStartIteration: Event<IIterationStep>  = this._onDidStartIter.event;

	private readonly _traces:     ITraceNode[]     = [];
	private readonly _iterations: IIterationStep[] = [];

	async recordTrace(_taskId: string, node: Omit<ITraceNode, 'id' | 'timestamp'>): Promise<void> {
		const trace: ITraceNode = {
			...node,
			id: `trace_${Date.now()}_${this._traces.length}`,
			timestamp: new Date().toISOString()
		};
		this._traces.push(trace);
		this._onDidAddTrace.fire(trace);
	}

	async recordIteration(_taskId: string, step: IIterationStep): Promise<void> {
		this._iterations.push(step);
		this._onDidStartIter.fire(step);
	}

	async getTraces(_taskId: string): Promise<ITraceNode[]> {
		return [...this._traces];
	}

	async getIterations(_taskId: string): Promise<IIterationStep[]> {
		return [...this._iterations];
	}

	clearAll(): void {
		this._traces.length    = 0;
		this._iterations.length = 0;
	}
}
