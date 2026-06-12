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
const net = __importStar(require("net"));
const coordinator_1 = require("./coordinator");
class AgentDaemon {
    port;
    workspaceDir;
    dbPath;
    server;
    coordinator;
    activeSocket = null;
    constructor(port = 49000, workspaceDir, dbPath) {
        this.port = port;
        this.workspaceDir = workspaceDir;
        this.dbPath = dbPath;
        this.coordinator = new coordinator_1.AgentCoordinator(workspaceDir, dbPath, (status) => this.broadcast('status', status), (trace) => this.broadcast('trace', trace), (iter) => this.broadcast('iteration', iter));
    }
    async start() {
        await this.coordinator.initialize();
        this.server = net.createServer((socket) => {
            console.log('Daemon: VS Code IDE renderer connected.');
            this.activeSocket = socket;
            let dataBuffer = '';
            socket.on('data', async (chunk) => {
                dataBuffer += chunk.toString();
                // Standard newline delimiter for JSON RPC packets
                if (dataBuffer.endsWith('\n')) {
                    try {
                        const request = JSON.parse(dataBuffer.trim());
                        dataBuffer = ''; // Reset
                        await this.handleRequest(request);
                    }
                    catch (e) {
                        this.sendError(`Parsing error: ${e.message}`);
                        dataBuffer = '';
                    }
                }
            });
            socket.on('end', () => {
                console.log('Daemon: VS Code connection closed.');
                if (this.activeSocket === socket) {
                    this.activeSocket = null;
                }
            });
            socket.on('error', (err) => {
                console.error('Daemon: Connection error:', err.message);
            });
        });
        this.server.listen(this.port, () => {
            console.log(`AgentIDE Daemon running on localhost:${this.port}`);
        });
    }
    async handleRequest(req) {
        const cmd = req.command;
        if (cmd === 'start') {
            const goal = req.goal;
            const targetFile = req.targetFile || 'app.py';
            const maxIter = req.maxIterations || 10;
            // Start background execution
            this.coordinator.executeGoal(goal, targetFile, maxIter).then((success) => {
                this.broadcast('finished', { success });
            }).catch((err) => {
                this.sendError(`Coordinator exception: ${err.message}`);
            });
        }
        else if (cmd === 'cancel') {
            this.coordinator.cancel();
            this.broadcast('cancelled', {});
        }
        else if (cmd === 'permissions') {
            this.coordinator.updatePermissions(req.permissions);
        }
        else if (cmd === 'ping') {
            this.sendPacket('pong', {});
        }
    }
    broadcast(type, data) {
        this.sendPacket(type, data);
    }
    sendPacket(type, data) {
        if (this.activeSocket) {
            const packet = JSON.stringify({ type, data }) + '\n';
            this.activeSocket.write(packet);
        }
    }
    sendError(msg) {
        this.sendPacket('error', { message: msg });
    }
    stop() {
        return new Promise((resolve) => {
            if (this.activeSocket) {
                this.activeSocket.destroy();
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
// Main execution process stub
if (require.main === module) {
    const workspace = process.argv[2] || process.cwd();
    const dbDir = path.join(workspace, '.workspace', 'agentide', 'db');
    const daemon = new AgentDaemon(49000, workspace, dbDir);
    daemon.start().catch((err) => {
        console.error('Fatal Daemon Startup Error:', err);
    });
}
const path = __importStar(require("path"));
//# sourceMappingURL=daemon.js.map