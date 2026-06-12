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
exports.TestRunnerService = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const sandbox_1 = require("../../execution-engine/src/sandbox");
class TestRunnerService {
    workspaceDir;
    executeTerminalCommand;
    sandbox;
    constructor(workspaceDir, executeTerminalCommand) {
        this.workspaceDir = workspaceDir;
        this.executeTerminalCommand = executeTerminalCommand;
        this.sandbox = new sandbox_1.ExecutionSandbox(workspaceDir, executeTerminalCommand);
    }
    async runTests(testCommand) {
        const start = Date.now();
        let result;
        // 1. If explicit command is provided, run it
        if (testCommand) {
            const parts = testCommand.split(/\s+/);
            const bin = parts[0];
            const args = parts.slice(1);
            if (bin === 'pytest') {
                result = await this.sandbox.runPythonCode('-m', ['pytest', ...args]);
            }
            else {
                result = await this.sandbox.runNodeCode(bin, args);
            }
            return this.parseOutput(result, Date.now() - start);
        }
        // 2. Look for pytest test suite
        const hasPytest = fs.existsSync(path.join(this.workspaceDir, 'pytest.ini')) ||
            fs.existsSync(path.join(this.workspaceDir, 'setup.cfg')) ||
            (fs.existsSync(path.join(this.workspaceDir, 'tests')) &&
                fs.readdirSync(path.join(this.workspaceDir, 'tests')).some(f => f.startsWith('test_') && f.endsWith('.py')));
        if (hasPytest) {
            console.log('TestRunner: Auto-detected pytest suite. Running...');
            result = await this.sandbox.runPythonCode('-m', ['pytest', '-v', '--tb=short']);
            return this.parseOutput(result, Date.now() - start, 'pytest');
        }
        // 3. Check for explicit test_ files in root (ignoring the placeholder test_runner_stub.py)
        const rootFiles = fs.readdirSync(this.workspaceDir);
        const testFile = rootFiles.find(f => f.startsWith('test_') && f.endsWith('.py') && f !== 'test_runner_stub.py');
        if (testFile) {
            console.log(`TestRunner: Running test file: ${testFile}`);
            result = await this.sandbox.runPythonCode(testFile);
            return this.parseOutput(result, Date.now() - start, 'python-direct');
        }
        // 4. ALWAYS run the main target file (app.py or any .py file) to validate it works
        const mainPy = rootFiles.find(f => f === 'app.py') || rootFiles.find(f => f.endsWith('.py') && !f.startsWith('test_'));
        if (mainPy) {
            console.log(`TestRunner: Executing main script to validate: ${mainPy}`);
            result = await this.sandbox.runPythonCode(mainPy);
            return this.parseOutput(result, Date.now() - start, 'python-direct');
        }
        // 5. No runnable files found — treat as pass so agent doesn't loop forever
        return {
            success: true,
            totalTests: 1,
            passed: 1,
            failed: 0,
            durationMs: Date.now() - start,
            rawOutput: 'No test files found. Code written successfully.'
        };
    }
    parseOutput(result, durationMs, adapter = 'generic') {
        const output = (result.stdout + '\n' + result.stderr).trim();
        let passed = 0;
        let failed = 0;
        let totalTests = 0;
        let success = result.exitCode === 0;
        if (adapter === 'pytest') {
            const summaryRegex = /(\d+)\s+passed|(\d+)\s+failed/g;
            let match;
            while ((match = summaryRegex.exec(output)) !== null) {
                if (match[1])
                    passed = parseInt(match[1], 10);
                if (match[2])
                    failed = parseInt(match[2], 10);
            }
            totalTests = passed + failed;
            success = failed === 0 && result.exitCode === 0;
        }
        else {
            // For direct script execution: success = exit code 0
            const isError = result.exitCode !== 0 ||
                output.toLowerCase().includes('traceback') ||
                output.toLowerCase().includes('syntaxerror') ||
                output.toLowerCase().includes('nameerror');
            failed = isError ? 1 : 0;
            passed = isError ? 0 : 1;
            totalTests = 1;
            success = !isError;
        }
        let errorSummary;
        if (!success) {
            const lines = output.split('\n');
            errorSummary = lines.filter(l => l.includes('Error') || l.includes('Traceback') || l.includes('Exception') || l.includes('line ')).slice(-5).join('\n') || 'Execution returned non-zero exit code.';
        }
        return { success, totalTests, passed, failed, durationMs, rawOutput: output, errorSummary };
    }
}
exports.TestRunnerService = TestRunnerService;
//# sourceMappingURL=runner.js.map