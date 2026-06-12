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
exports.ExecutionSandbox = void 0;
const child_process_1 = require("child_process");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
class ExecutionSandbox {
    workspaceDir;
    constructor(workspaceDir) {
        this.workspaceDir = workspaceDir;
        if (!fs.existsSync(workspaceDir)) {
            fs.mkdirSync(workspaceDir, { recursive: true });
        }
    }
    async runPythonCode(scriptPath, args = [], timeoutMs = 10000) {
        // Automatically configures a temporary python virtual environment (venv) if it doesn't exist
        const venvDir = path.join(this.workspaceDir, '.agentide_venv');
        const isWin = process.platform === 'win32';
        const pythonBin = isWin
            ? path.join(venvDir, 'Scripts', 'python.exe')
            : path.join(venvDir, 'bin', 'python');
        if (!fs.existsSync(pythonBin)) {
            console.log('Sandbox configuring isolated Python venv...');
            await new Promise((resolve, reject) => {
                (0, child_process_1.exec)(`python -m venv "${venvDir}"`, (err) => {
                    if (err)
                        reject(new Error(`Failed to configure Python venv: ${err.message}`));
                    else
                        resolve();
                });
            });
        }
        return this.executeProcess(pythonBin, [scriptPath, ...args], timeoutMs);
    }
    async runNodeCode(scriptPath, args = [], timeoutMs = 10000) {
        const nodeBin = process.execPath; // Runs using current Node executable environment
        return this.executeProcess(nodeBin, [scriptPath, ...args], timeoutMs);
    }
    executeProcess(binary, args, timeoutMs) {
        return new Promise((resolve) => {
            const start = Date.now();
            let stdout = '';
            let stderr = '';
            let timeoutTriggered = false;
            const child = (0, child_process_1.spawn)(binary, args, {
                cwd: this.workspaceDir,
                env: {
                    ...process.env,
                    NODE_ENV: 'sandbox',
                    PYTHONUNBUFFERED: '1',
                    PATH: process.env['PATH'] // Ensure path resolution
                }
            });
            const timeout = setTimeout(() => {
                timeoutTriggered = true;
                child.kill('SIGKILL');
            }, timeoutMs);
            child.stdout.on('data', (data) => {
                stdout += data.toString();
            });
            child.stderr.on('data', (data) => {
                stderr += data.toString();
            });
            child.on('close', (code) => {
                clearTimeout(timeout);
                resolve({
                    exitCode: code ?? -1,
                    stdout,
                    stderr,
                    runtimeMs: Date.now() - start,
                    timeoutTriggered
                });
            });
            child.on('error', (err) => {
                clearTimeout(timeout);
                resolve({
                    exitCode: -1,
                    stdout,
                    stderr: err.message + '\n' + stderr,
                    runtimeMs: Date.now() - start,
                    timeoutTriggered: false
                });
            });
        });
    }
}
exports.ExecutionSandbox = ExecutionSandbox;
//# sourceMappingURL=sandbox.js.map