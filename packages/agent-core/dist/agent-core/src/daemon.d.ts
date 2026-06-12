export declare class AgentDaemon {
    private readonly port;
    private readonly workspaceDir;
    private readonly dbPath;
    private server;
    private coordinator;
    private currentStatus;
    private sseClients;
    constructor(port: number, workspaceDir: string, dbPath: string);
    start(): Promise<void>;
    private broadcast;
    private sendError;
    stop(): Promise<void>;
}
