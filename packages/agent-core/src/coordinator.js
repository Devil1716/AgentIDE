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
exports.AgentCoordinator = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const runtime_1 = require("../../tool-runtime/src/runtime");
const router_1 = require("../../local-llm/src/router");
class AgentCoordinator {
    workspaceDir;
    dbPath;
    onStatusChange;
    onTraceAdded;
    onIterationStarted;
    executeTerminalCommand;
    toolRuntime;
    modelRouter;
    iterationsUsed = 0;
    maxIterations = 10;
    isCancelled = false;
    constructor(workspaceDir, dbPath, onStatusChange, onTraceAdded, onIterationStarted, executeTerminalCommand) {
        this.workspaceDir = workspaceDir;
        this.dbPath = dbPath;
        this.onStatusChange = onStatusChange;
        this.onTraceAdded = onTraceAdded;
        this.onIterationStarted = onIterationStarted;
        this.executeTerminalCommand = executeTerminalCommand;
        this.toolRuntime = new runtime_1.ToolRuntime(workspaceDir, undefined, executeTerminalCommand);
        this.modelRouter = new router_1.ModelRouter(path.join(dbPath, 'benchmarks.db'));
    }
    async initialize() {
        await this.modelRouter.initialize();
    }
    cancel() {
        this.isCancelled = true;
    }
    updatePermissions(perms) {
        this.toolRuntime.updatePermissions(perms);
    }
    updateModel(modelName) {
        this.modelRouter.selectActiveModel(modelName);
    }
    // === MAIN AGENT PIPELINE ===
    async executeGoal(goal, targetFile = 'app.py', maxIter = 10) {
        this.maxIterations = maxIter;
        this.iterationsUsed = 0;
        this.isCancelled = false;
        this.onTraceAdded({ type: 'plan', title: 'Task Received', description: `Goal: "${goal}"` });
        try {
            // Step 1: Plan
            this.onStatusChange({ state: 'planning', iterationsUsed: 0, maxIterations: maxIter });
            const plan = await this.runPlanner(goal);
            this.onTraceAdded({ type: 'plan', title: 'Plan Generated', description: plan.substring(0, 300) });
            let lastCode = undefined;
            let lastError = undefined;
            let lastDebugFix = undefined;
            // Always reset the target file to the stub once before the iteration loop starts
            const fullPath = path.join(this.workspaceDir, targetFile);
            fs.writeFileSync(fullPath, '# todo\n', 'utf8');
            while (this.iterationsUsed < this.maxIterations && !this.isCancelled) {
                this.iterationsUsed++;
                const iterEvent = {
                    iteration: this.iterationsUsed,
                    plan: `Iteration ${this.iterationsUsed}: Writing and testing code`,
                    isSuccess: false
                };
                this.onTraceAdded({ type: 'edit', title: `Iteration ${this.iterationsUsed}`, description: 'Generating code...' });
                // Step 2: Reset file and generate code
                this.onStatusChange({ state: 'coding', currentStep: `Writing code (attempt ${this.iterationsUsed})`, iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const diffBlock = await this.runCoder(goal, plan, targetFile, lastCode, lastError, lastDebugFix);
                iterEvent.codeChanges = diffBlock;
                // Step 3: Apply the diff
                this.onStatusChange({ state: 'executing', currentStep: 'Applying code changes', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const editRes = await this.toolRuntime.editFileDiff(targetFile, diffBlock);
                if (!editRes.success) {
                    this.onTraceAdded({ type: 'failure', title: 'Diff Apply Failed', description: editRes.error || 'Could not apply diff.' });
                    iterEvent.testOutput = editRes.error;
                    iterEvent.repairStrategy = 'Retrying code generation.';
                    this.onIterationStarted(iterEvent);
                    lastError = editRes.error;
                    lastCode = undefined;
                    lastDebugFix = 'Retrying code generation because the diff applicator failed to parse or apply the generated diff.';
                    continue;
                }
                // Extract the actual code written to the file so we can pass it to the next iteration if it fails
                lastCode = fs.readFileSync(fullPath, 'utf8');
                this.onTraceAdded({ type: 'edit', title: 'Code Applied', description: `Successfully wrote code to ${targetFile}` });
                // Step 4: Execute and test
                this.onStatusChange({ state: 'executing', currentStep: 'Running code...', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const testRes = await this.toolRuntime.runTests();
                iterEvent.testOutput = testRes.output;
                if (testRes.success) {
                    iterEvent.isSuccess = true;
                    this.onIterationStarted(iterEvent);
                    this.onTraceAdded({
                        type: 'success',
                        title: '✅ Task Complete!',
                        description: `Code written and executed successfully in ${this.iterationsUsed} iteration(s).`,
                        details: testRes.output
                    });
                    this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                    return true;
                }
                // Step 5: Debug and retry
                this.onStatusChange({ state: 'debugging', currentStep: 'Analyzing errors...', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const debugFix = await this.runDebugger(testRes.error || testRes.output);
                iterEvent.repairStrategy = debugFix;
                this.onIterationStarted(iterEvent);
                this.onTraceAdded({ type: 'repair', title: 'Debug Strategy', description: debugFix.substring(0, 200) });
                lastError = testRes.error || testRes.output;
                lastDebugFix = debugFix;
            }
            this.onTraceAdded({
                type: 'failure',
                title: 'Max Iterations Reached',
                description: `Could not complete the task in ${maxIter} iterations.`
            });
            this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
            return false;
        }
        catch (e) {
            this.onTraceAdded({ type: 'failure', title: 'Coordinator Error', description: e.message });
            this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
            return false;
        }
    }
    async runPlanner(goal) {
        const prompt = `You are a planning agent. The user wants to: "${goal}"\n\nBriefly describe what Python code needs to be written (2-3 sentences max).`;
        return this.modelRouter.generateCompletion(prompt, 'planning');
    }
    async runCoder(goal, plan, targetFile, lastCode, lastError, lastDebugFix) {
        let prompt = `You are a Python code generation agent.

TASK: "${goal}"
PLAN: ${plan}
TARGET FILE: ${targetFile} `;
        if (lastCode) {
            prompt += `(currently contains the code from the previous attempt)`;
        }
        else {
            prompt += `(currently contains only "# todo")`;
        }
        if (lastCode && lastError && lastDebugFix) {
            prompt += `

PREVIOUS ATTEMPT DETAILS:
We previously generated this code:
\`\`\`python
${lastCode}
\`\`\`

It failed with this error:
\`\`\`
${lastError}
\`\`\`

Debugger Analysis / Recommended Fix:
${lastDebugFix}

Please generate the corrected Python implementation, making sure to resolve the error described above.`;
        }
        prompt += `

Generate ONLY a search-and-replace block in this exact format:
<<<<<<< SEARCH
${lastCode ? '[exact code block from the previous attempt that needs to be replaced]' : '# todo'}
=======
[new code block here]
>>>>>>> REPLACE

Important: Include if __name__ == '__main__': block that demonstrates the code works and prints output to the cmd. You have full internet access and can use libraries like 'requests' or 'urllib'. You also have full command-line access and can execute system commands using 'subprocess' or 'os' modules if needed.`;
        return this.modelRouter.generateCompletion(prompt, 'algorithms');
    }
    async runDebugger(errorOutput) {
        const prompt = `A Python script failed with this error:\n${errorOutput}\n\nBriefly explain the fix needed (1-2 sentences).`;
        return this.modelRouter.generateCompletion(prompt, 'refactoring');
    }
}
exports.AgentCoordinator = AgentCoordinator;
//# sourceMappingURL=coordinator.js.map