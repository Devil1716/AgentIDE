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
    constructor(port = 49000, workspaceDir, dbPath) {
        this.port = port;
        this.workspaceDir = workspaceDir;
        this.dbPath = dbPath;
        this.coordinator = new coordinator_1.AgentCoordinator(workspaceDir, dbPath, (status) => {
            this.currentStatus = status;
            this.broadcast('status', status);
        }, (trace) => this.broadcast('trace', trace), (iter) => this.broadcast('iteration', iter));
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
    sendError(msg) {
        this.broadcast('error', { message: msg });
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