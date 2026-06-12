"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentDaemon = void 0;
const http = __importStar(require("http"));
const path = __importStar(require("path"));
const coordinator_1 = require("./coordinator");
class AgentDaemon {
    port;
    workspaceDir;
    dbPath;
    server;
    coordinator;
    currentStatus = {};
    sseClients = [];
    pendingTerminalCommands = new Map();
    constructor(port = 49000, workspaceDir, dbPath) {
        this.port = port;
        this.workspaceDir = workspaceDir;
        this.dbPath = dbPath;
        this.coordinator = new coordinator_1.AgentCoordinator(workspaceDir, dbPath, (status) => {
            this.currentStatus = status;
            this.broadcast('status', status);
        }, (trace) => this.broadcast('trace', trace), (iter) => this.broadcast('iteration', iter), (binary, args) => this.executeTerminalCommandOnClient(binary, args));
    }
    executeTerminalCommandOnClient(binary, args) {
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
            child.stdout.on('data', (data) => {
                const str = data.toString();
                stdout += str;
                // Stream output data in real-time to the client
                this.broadcast('terminal_data', { id, data: str });
            });
            child.stderr.on('data', (data) => {
                const str = data.toString();
                stderr += str;
                // Stream stderr data in real-time to the client
                this.broadcast('terminal_data', { id, data: str });
            });
            child.on('close', (exitCode) => {
                const code = exitCode ?? -1;
                // Stream exit event in real-time to the client
                this.broadcast('terminal_exit', { id, exitCode: code });
                resolve({
                    exitCode: code,
                    stdout,
                    stderr
                });
            });
            child.on('error', (err) => {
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
    async start() {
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
                    }
                    catch (e) {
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
                    }
                    catch (e) {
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
                    }
                    catch (e) {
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
    broadcast(type, data) {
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
    emitProposal(event) {
        this.broadcast('proposal', event);
    }
    /**
     * Emit a tool call event when AgentCoordinator invokes a tool
     * Requirements: 3.1
     */
    emitToolCall(event) {
        this.broadcast('tool_call', event);
    }
    /**
     * Emit a debug start event when entering the Debugger phase
     * Requirements: 5.3
     */
    emitDebugStart(event) {
        this.broadcast('debug_start', event);
    }
    /**
     * Emit a budget exceeded event when iteration limit is reached
     * Requirements: 5.6
     */
    emitBudgetExceeded(event) {
        this.broadcast('budget_exceeded', event);
    }
    /**
     * Emit a model unavailable event when selected model fails to respond
     * Requirements: 9.6
     */
    emitModelUnavailable(event) {
        this.broadcast('model_unavailable', event);
    }
    /**
     * Emit a context warning event when workspace search fails
     * Requirements: 6.6
     */
    emitContextWarning(event) {
        this.broadcast('context_warning', event);
    }
    /**
     * Emit an apply error event when disk write fails for a Change_Proposal
     * Requirements: 2.4
     */
    emitApplyError(event) {
        this.broadcast('apply_error', event);
    }
    sendError(msg) {
        this.broadcast('error', { message: msg });
    }
    mapPermissionStateToWorkspacePermissions(state) {
        const perms = {};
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
    stop() {
        return new Promise((resolve) => {
            for (const client of this.sseClients) {
                client.end();
            }
            if (this.server) {
                this.server.close(() => resolve());
            }
            else {
                resolve();
            }
        });
    }
}
exports.AgentDaemon = AgentDaemon;
if (require.main === module) {
    const workspace = process.argv[2] || process.cwd();
    const dbDir = path.join(workspace, '.workspace', 'agentide', 'db');
    const daemon = new AgentDaemon(49000, workspace, dbDir);
    daemon.start().catch((err) => {
        console.error('Fatal Daemon Startup Error:', err);
    });
}
//# sourceMappingURL=daemon.js.map