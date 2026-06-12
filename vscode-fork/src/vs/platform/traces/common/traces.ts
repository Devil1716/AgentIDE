import { createDecorator } from 'vs/platform/instantiation/common/instantiation';
import { Event } from 'vs/base/common/event';

export const ITracesService = createDecorator<ITracesService>('tracesService');

export interface ITraceNode {
	id: string;
	timestamp: string;
	type: 'plan' | 'read' | 'write' | 'edit' | 'test_run' | 'failure' | 'repair' | 'success';
	title: string;
	description: string;
	details?: string; // Captured stdout, stack traces, or unified diffs
	iteration: number;
}

export interface IIterationStep {
	iteration: number;
	plan: string;
	codeChanges?: string; // Search-and-Replace diff blocks
	testCommand?: string;
	testOutput?: string;
	isSuccess: boolean;
	repairStrategy?: string;
}

export interface ITracesService {
	readonly _serviceBrand: undefined;

	readonly onDidAddTrace: Event<ITraceNode>;
	readonly onDidStartIteration: Event<IIterationStep>;

	// Retrieve all trace steps for the current session
	getTraces(taskId: string): Promise<ITraceNode[]>;

	// Retrieve comprehensive iterations details (including diffs and outputs)
	getIterations(taskId: string): Promise<IIterationStep[]>;

	// Record a trace step dynamically from the background Daemon
	recordTrace(taskId: string, node: Omit<ITraceNode, 'id' | 'timestamp'>): Promise<void>;

	// Record a finished iteration
	recordIteration(taskId: string, step: IIterationStep): Promise<void>;
}
