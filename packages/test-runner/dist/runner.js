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
const execution_engine_1 = require("../../execution-engine");
class TestRunnerService {
    workspaceDir;
    sandbox;
    constructor(workspaceDir) {
        this.workspaceDir = workspaceDir;
        this.sandbox = new execution_engine_1.ExecutionSandbox(workspaceDir);
    }
    async runTests(testCommand) {
        const start = Date.now();
        let result;
        // 1. If explicit command is provided, parse and execute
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
        // 2. Auto-detect environment
        const isPythonProject = fs.existsSync(path.join(this.workspaceDir, 'requirements.txt')) ||
            fs.existsSync(path.join(this.workspaceDir, 'pytest.ini')) ||
            fs.existsSync(path.join(this.workspaceDir, 'tests')) && fs.readdirSync(path.join(this.workspaceDir, 'tests')).some(f => f.endsWith('.py'));
        if (isPythonProject) {
            console.log('TestRunner: Auto-detected Python project. Launching pytest adapter...');
            // Run python -m pytest inside sandbox
            result = await this.sandbox.runPythonCode('-m', ['pytest', '-v']);
            return this.parseOutput(result, Date.now() - start, 'pytest');
        }
        // Auto-detect JS/TS environment
        const pkgPath = path.join(this.workspaceDir, 'package.json');
        if (fs.existsSync(pkgPath)) {
            try {
                const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
                const deps = { ...pkg.dependencies, ...pkg.devDependencies };
                if (deps.vitest) {
                    console.log('TestRunner: Auto-detected Vitest project.');
                    result = await this.sandbox.runNodeCode('node_modules/vitest/vitest.mjs', ['run', '--reporter=verbose']);
                    return this.parseOutput(result, Date.now() - start, 'vitest');
                }
                else if (deps.jest) {
                    console.log('TestRunner: Auto-detected Jest project.');
                    result = await this.sandbox.runNodeCode('node_modules/jest/bin/jest.js', ['--verbose']);
                    return this.parseOutput(result, Date.now() - start, 'jest');
                }
                else if (deps.mocha) {
                    console.log('TestRunner: Auto-detected Mocha project.');
                    result = await this.sandbox.runNodeCode('node_modules/mocha/bin/mocha.js', ['--reporter=spec']);
                    return this.parseOutput(result, Date.now() - start, 'mocha');
                }
            }
            catch {
                // Failed parsing package.json, fallback
            }
        }
        // 3. Fallback: looking for test file matching and execute
        const files = fs.readdirSync(this.workspaceDir);
        const testFile = files.find(f => f.includes('test') && (f.endsWith('.py') || f.endsWith('.js')));
        if (testFile) {
            if (testFile.endsWith('.py')) {
                console.log(`TestRunner: Running singular Python script: ${testFile}`);
                result = await this.sandbox.runPythonCode(testFile);
                return this.parseOutput(result, Date.now() - start, 'python-direct');
            }
            else {
                console.log(`TestRunner: Running singular Node script: ${testFile}`);
                result = await this.sandbox.runNodeCode(testFile);
                return this.parseOutput(result, Date.now() - start, 'node-direct');
            }
        }
        return {
            success: true,
            totalTests: 0,
            passed: 0,
            failed: 0,
            durationMs: Date.now() - start,
            rawOutput: 'No tests found in environment.'
        };
    }
    parseOutput(result, durationMs, adapter = 'generic') {
        const output = result.stdout + '\n' + result.stderr;
        let passed = 0;
        let failed = 0;
        let totalTests = 0;
        let success = result.exitCode === 0;
        if (adapter === 'pytest') {
            // Pytest parsing regex: "5 passed, 2 failed in 0.12s"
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
        else if (adapter === 'jest' || adapter === 'vitest') {
            // Jest/Vitest parsing regex: "Tests:       2 failed, 4 passed, 6 total"
            const passMatch = /Tests:.*(\d+)\s+passed/i.exec(output);
            const failMatch = /Tests:.*(\d+)\s+failed/i.exec(output);
            if (passMatch)
                passed = parseInt(passMatch[1], 10);
            if (failMatch)
                failed = parseInt(failMatch[1], 10);
            totalTests = passed + failed;
            success = failed === 0 && result.exitCode === 0;
        }
        else {
            // Standard fallback
            const isError = result.exitCode !== 0 || output.toLowerCase().includes('failed') || output.toLowerCase().includes('error');
            failed = isError ? 1 : 0;
            passed = isError ? 0 : 1;
            totalTests = 1;
            success = !isError;
        }
        let errorSummary;
        if (!success) {
            // Extract last few lines or specific error reports
            const lines = output.split('\n');
            errorSummary = lines.filter(l => l.includes('FAIL') || l.includes('Error') || l.includes('Exception')).slice(-3).join('\n') || 'Execution returned non-zero code.';
        }
        return {
            success,
            totalTests,
            passed,
            failed,
            durationMs,
            rawOutput: output,
            errorSummary
        };
    }
}
exports.TestRunnerService = TestRunnerService;
//# sourceMappingURL=runner.js.map