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
exports.ToolRuntime = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const child_process_1 = require("child_process");
const runner_1 = require("../../test-runner/src/runner");
const sandbox_1 = require("../../execution-engine/src/sandbox");
class ToolRuntime {
    workspaceDir;
    permissions = {
        workspace_read: true,
        workspace_write: true,
        shell_execute: false,
        git_commit: true,
        internet_access: false
    };
    testRunner;
    sandbox;
    constructor(workspaceDir, initialPermissions) {
        this.workspaceDir = workspaceDir;
        if (initialPermissions) {
            this.permissions = { ...this.permissions, ...initialPermissions };
        }
        this.testRunner = new runner_1.TestRunnerService(workspaceDir);
        this.sandbox = new sandbox_1.ExecutionSandbox(workspaceDir);
    }
    updatePermissions(perms) {
        this.permissions = { ...this.permissions, ...perms };
    }
    verifyPermission(type) {
        if (!this.permissions[type]) {
            throw new Error(`Permission Denied: Agent does not have permission to execute action of type [${String(type)}]. Please enable it in Settings.`);
        }
    }
    // === READ FILE TOOL ===
    async readFile(relativeFilePath) {
        try {
            this.verifyPermission('workspace_read');
            const fullPath = path.join(this.workspaceDir, relativeFilePath);
            if (!fs.existsSync(fullPath)) {
                return { success: false, output: '', error: `File not found: ${relativeFilePath}` };
            }
            const content = fs.readFileSync(fullPath, 'utf8');
            return { success: true, output: content };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === WRITE FILE TOOL ===
    async writeFile(relativeFilePath, content) {
        try {
            this.verifyPermission('workspace_write');
            const fullPath = path.join(this.workspaceDir, relativeFilePath);
            const dir = path.dirname(fullPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(fullPath, content, 'utf8');
            return { success: true, output: `Successfully wrote file: ${relativeFilePath} (${Buffer.byteLength(content)} bytes)` };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === EDIT FILE TOOL (DIFF-BASED SEARCH & REPLACE) ===
    async editFileDiff(relativeFilePath, diffBlock) {
        try {
            this.verifyPermission('workspace_write');
            const fullPath = path.join(this.workspaceDir, relativeFilePath);
            if (!fs.existsSync(fullPath)) {
                const dir = path.dirname(fullPath);
                if (!fs.existsSync(dir)) {
                    fs.mkdirSync(dir, { recursive: true });
                }
                fs.writeFileSync(fullPath, '// todo\n', 'utf8');
            }
            const content = fs.readFileSync(fullPath, 'utf8');
            // Extract Search and Replace blocks
            const searchMarker = '<<<<<<< SEARCH';
            const dividerMarker = '=======';
            const replaceMarker = '>>>>>>> REPLACE';
            const searchIndex = diffBlock.indexOf(searchMarker);
            const dividerIndex = diffBlock.indexOf(dividerMarker);
            const replaceIndex = diffBlock.indexOf(replaceMarker);
            if (searchIndex === -1 || dividerIndex === -1 || replaceIndex === -1) {
                return {
                    success: false,
                    output: '',
                    error: `Invalid Search-and-Replace block format. Must contain <<<<<<< SEARCH, =======, and >>>>>>> REPLACE.`
                };
            }
            const searchContent = diffBlock.substring(searchIndex + searchMarker.length, dividerIndex).replace(/^\r?\n|\r?\n$/g, '');
            const replaceContent = diffBlock.substring(dividerIndex + dividerMarker.length, replaceIndex).replace(/^\r?\n|\r?\n$/g, '');
            // Surgical replacement verification
            if (!content.includes(searchContent)) {
                return {
                    success: false,
                    output: '',
                    error: `Search block not found exactly as written in the target file. Check coordinates and spaces.\nOriginal Search Query attempted:\n${searchContent}`
                };
            }
            const updatedContent = content.replace(searchContent, replaceContent);
            fs.writeFileSync(fullPath, updatedContent, 'utf8');
            return {
                success: true,
                output: `Successfully applied code diff to file: ${relativeFilePath}`
            };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === SEARCH WORKSPACE TOOL (Ripgrep standard fallback) ===
    async searchWorkspace(query) {
        try {
            this.verifyPermission('workspace_read');
            const results = [];
            const walk = (dir) => {
                const files = fs.readdirSync(dir);
                for (const f of files) {
                    const fullPath = path.join(dir, f);
                    const stat = fs.statSync(fullPath);
                    if (stat.isDirectory()) {
                        if (f === 'node_modules' || f === '.git' || f === '.agentide_venv')
                            continue;
                        walk(fullPath);
                    }
                    else if (f.endsWith('.py') || f.endsWith('.js') || f.endsWith('.ts') || f.endsWith('.txt') || f.endsWith('.md')) {
                        const content = fs.readFileSync(fullPath, 'utf8');
                        if (content.includes(query)) {
                            results.push(path.relative(this.workspaceDir, fullPath));
                        }
                    }
                }
            };
            walk(this.workspaceDir);
            return {
                success: true,
                output: results.length > 0
                    ? `Found occurrences in: \n- ${results.join('\n- ')}`
                    : 'No matches found.'
            };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === RUN TESTS TOOL ===
    async runTests(testCommand) {
        try {
            this.verifyPermission('shell_execute');
            const testRes = await this.testRunner.runTests(testCommand);
            return {
                success: testRes.success,
                output: `Tests Execution Result:\nPassed: ${testRes.passed}/${testRes.totalTests}\nFailed: ${testRes.failed}\nDuration: ${testRes.durationMs}ms\n\nFull Output:\n${testRes.rawOutput}`,
                error: testRes.errorSummary
            };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === RUN SHELL COMMAND TOOL ===
    async runCommand(command, args = []) {
        try {
            this.verifyPermission('shell_execute');
            // Delegate subprocess execute to Sandbox
            const res = await this.sandbox.runNodeCode(command, args);
            return {
                success: res.exitCode === 0,
                output: `Command [${command} ${args.join(' ')}] exited with code: ${res.exitCode}\n\nSTDOUT:\n${res.stdout}\n\nSTDERR:\n${res.stderr}`
            };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    // === GIT COMMAND TOOLS ===
    async gitDiff() {
        try {
            this.verifyPermission('git_commit');
            const diff = (0, child_process_1.execSync)('git diff', { cwd: this.workspaceDir }).toString();
            return { success: true, output: diff || 'No active local git changes.' };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
    async gitCommit(message) {
        try {
            this.verifyPermission('git_commit');
            (0, child_process_1.execSync)('git add .', { cwd: this.workspaceDir });
            const out = (0, child_process_1.execSync)(`git commit -m "${message}"`, { cwd: this.workspaceDir }).toString();
            return { success: true, output: out };
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
    }
}
exports.ToolRuntime = ToolRuntime;
//# sourceMappingURL=runtime.js.map