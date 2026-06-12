import { Event } from 'vs/base/common/event';
export declare const ITracesService: any;
export interface ITraceNode {
    id: string;
    timestamp: string;
    type: 'plan' | 'read' | 'write' | 'edit' | 'test_run' | 'failure' | 'repair' | 'success';
    title: string;
    description: string;
    details?: string;
    iteration: number;
}
export interface IIterationStep {
    iteration: number;
    plan: string;
    codeChanges?: string;
    testCommand?: string;
    testOutput?: string;
    isSuccess: boolean;
    repairStrategy?: string;
}
export interface ITracesService {
    readonly _serviceBrand: undefined;
    readonly onDidAddTrace: Event<ITraceNode>;
    readonly onDidStartIteration: Event<IIterationStep>;
    getTraces(taskId: string): Promise<ITraceNode[]>;
    getIterations(taskId: string): Promise<IIterationStep[]>;
    recordTrace(taskId: string, node: Omit<ITraceNode, 'id' | 'timestamp'>): Promise<void>;
    recordIteration(taskId: string, step: IIterationStep): Promise<void>;
}
