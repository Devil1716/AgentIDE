export declare class AgentDaemon {
    private readonly port;
    private readonly workspaceDir;
    private readonly dbPath;
    private server;
    private coordinator;
    private activeSocket;
    constructor(port: number, workspaceDir: string, dbPath: string);
    start(): Promise<void>;
    private handleRequest;
    private broadcast;
    private sendPacket;
    private sendError;
    stop(): Promise<void>;
}
