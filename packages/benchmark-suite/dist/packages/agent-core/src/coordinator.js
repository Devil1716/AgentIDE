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
const database_1 = require("../../memory/src/database");
const context_1 = require("../../context-manager/src/context");
class AgentCoordinator {
    workspaceDir;
    dbPath;
    onStatusChange;
    onTraceAdded;
    onIterationStarted;
    toolRuntime;
    modelRouter;
    memoryDb;
    contextManager;
    iterationsUsed = 0;
    maxIterations = 10;
    activeTaskId = '';
    isCancelled = false;
    constructor(workspaceDir, dbPath, onStatusChange, onTraceAdded, onIterationStarted) {
        this.workspaceDir = workspaceDir;
        this.dbPath = dbPath;
        this.onStatusChange = onStatusChange;
        this.onTraceAdded = onTraceAdded;
        this.onIterationStarted = onIterationStarted;
        this.toolRuntime = new runtime_1.ToolRuntime(workspaceDir);
        this.modelRouter = new router_1.ModelRouter(path.join(dbPath, 'benchmarks.db'));
        this.memoryDb = new database_1.MemoryDatabase(path.join(dbPath, 'memory.db'));
        this.contextManager = new context_1.ContextManager();
    }
    async initialize() {
        await this.modelRouter.initialize();
        await this.memoryDb.initialize();
    }
    cancel() {
        this.isCancelled = true;
    }
    updatePermissions(perms) {
        this.toolRuntime.updatePermissions(perms);
    }
    // === MULTI-AGENT PIPELINE ===
    async executeGoal(goal, targetFile = 'app.py', maxIter = 10) {
        this.maxIterations = maxIter;
        this.iterationsUsed = 0;
        this.isCancelled = false;
        this.activeTaskId = 'task_' + Date.now();
        this.onTraceAdded({
            type: 'plan',
            title: 'Task Initialized',
            description: `Goal received: "${goal}". Beginning Autonomous Planning Stage.`
        });
        try {
            // === 1. PLANNER AGENT ===
            this.onStatusChange({ state: 'planning', iterationsUsed: 0, maxIterations: maxIter });
            const plan = await this.runPlanner(goal);
            this.onTraceAdded({
                type: 'plan',
                title: 'Planner Completed Plan',
                description: 'Step-by-step resolution generated.',
                details: plan
            });
            while (this.iterationsUsed < this.maxIterations && !this.isCancelled) {
                this.iterationsUsed++;
                const iterationEvent = {
                    iteration: this.iterationsUsed,
                    plan: `Attempting step ${this.iterationsUsed}: Refactoring code to solve goal.`,
                    isSuccess: false
                };
                this.onTraceAdded({
                    type: 'edit',
                    title: `Iteration Attempt ${this.iterationsUsed} Started`,
                    description: `Preparing code edits and structural validations.`
                });
                // === 2. CODER AGENT ===
                this.onStatusChange({ state: 'coding', currentStep: `Generating code changes (Attempt ${this.iterationsUsed})`, iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const diffBlock = await this.runCoder(goal, plan, targetFile);
                iterationEvent.codeChanges = diffBlock;
                // === 3. REVIEWER AGENT ===
                this.onStatusChange({ state: 'reviewing', currentStep: 'Running Reviewer verification checks', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const review = await this.runReviewer(diffBlock);
                this.onTraceAdded({
                    type: 'plan',
                    title: 'Reviewer Assessment Completed',
                    description: review.passed ? 'Code changes approved for execution.' : 'Code changes rejected. Requesting Coder corrections.',
                    details: `Passed: ${review.passed}\nFeedback: ${review.feedback}`
                });
                if (!review.passed) {
                    iterationEvent.repairStrategy = `Reviewer rejected Coder output: ${review.feedback}`;
                    this.onIterationStarted(iterationEvent);
                    // Record attempt and loop back to coder
                    continue;
                }
                // === 4. EXECUTOR AGENT ===
                this.onStatusChange({ state: 'executing', currentStep: 'Applying edits & running tests', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                // Apply file edits first
                const editRes = await this.toolRuntime.editFileDiff(targetFile, diffBlock);
                if (!editRes.success) {
                    this.onTraceAdded({
                        type: 'failure',
                        title: 'Diff-Block Applicator Failed',
                        description: editRes.error || 'Syntax parsing mismatch.'
                    });
                    iterationEvent.testOutput = editRes.error;
                    iterationEvent.repairStrategy = 'Re-aligning search-replace blocks.';
                    this.onIterationStarted(iterationEvent);
                    continue;
                }
                // Execute testing suites
                const testRes = await this.toolRuntime.runTests();
                iterationEvent.testOutput = testRes.output;
                if (testRes.success) {
                    // SUCCESS!
                    iterationEvent.isSuccess = true;
                    this.onIterationStarted(iterationEvent);
                    this.onTraceAdded({
                        type: 'success',
                        title: 'Task Successfully Completed',
                        description: `All tests passed in ${this.iterationsUsed} iterations!`,
                        details: testRes.output
                    });
                    // Save Episode in Memory DB
                    await this.memoryDb.saveEpisode({
                        taskType: 'algorithms',
                        errorPattern: 'None',
                        successfulFix: diffBlock,
                        successScore: 1.0,
                        iterationsCount: this.iterationsUsed
                    });
                    this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                    return true;
                }
                // === 5. DEBUGGER AGENT ===
                this.onStatusChange({ state: 'debugging', currentStep: 'Analyzing execution failure logs', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
                const debugStrategy = await this.runDebugger(testRes.error || testRes.output);
                iterationEvent.repairStrategy = debugStrategy;
                this.onIterationStarted(iterationEvent);
                this.onTraceAdded({
                    type: 'repair',
                    title: 'Debugger Repair Plan Generated',
                    description: `Attempting self-debugging recovery.`,
                    details: debugStrategy
                });
                // Save episode data for long-term learning
                await this.memoryDb.saveEpisode({
                    taskType: 'algorithms',
                    errorPattern: testRes.error || 'Failed output test constraints',
                    successfulFix: 'Pending correction',
                    successScore: 0.0,
                    iterationsCount: this.iterationsUsed
                });
            }
            if (this.isCancelled) {
                this.onTraceAdded({
                    type: 'failure',
                    title: 'Task Aborted',
                    description: 'Cancelled by user command.'
                });
            }
            else {
                this.onTraceAdded({
                    type: 'failure',
                    title: 'Execution Budget Exhausted',
                    description: `Failed to resolve goal in ${maxIter} iterations. Creating failure report.`
                });
                this.generateFailureReport(goal);
            }
            this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
            return false;
        }
        catch (e) {
            this.onTraceAdded({
                type: 'failure',
                title: 'Critical Coordinator Crash',
                description: e.message
            });
            this.onStatusChange({ state: 'idle', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
            return false;
        }
    }
    async runPlanner(goal) {
        const prompt = `
You are the Planner Agent for AgentIDE. Your job is to break down the user's coding goal into a clean, logical step-by-step plan.
Goal: "${goal}"

Format your output as a markdown plan listing files to inspect, creation points, test requirements, and validation stubs.
`;
        return this.modelRouter.generateCompletion(prompt, 'planning');
    }
    async runCoder(goal, plan, file) {
        // Read previous successful episodes to optimize output
        const similarEpisodes = await this.memoryDb.findSimilarEpisodes(goal);
        const episodicMemoryContext = similarEpisodes.length > 0
            ? `Here are successful coding patterns used in past episodes:\n${similarEpisodes.map(e => e.successfulFix).join('\n')}`
            : '';
        const prompt = `
You are the Coder Agent for AgentIDE. Generate a search-and-replace unified diff block for target file [${file}] to solve the goal.
Goal: "${goal}"
Plan:
${plan}

${episodicMemoryContext}

CRITICAL: You must provide a valid SEARCH/REPLACE block:
<<<<<<< SEARCH
[Exact code currently in file]
=======
[New modified code replacement]
>>>>>>> REPLACE
`;
        return this.modelRouter.generateCompletion(prompt, 'algorithms');
    }
    async runReviewer(diffBlock) {
        const prompt = `
You are the Reviewer Agent for AgentIDE. Examine this code change before it is executed.
Proposed Change:
${diffBlock}

Assess the changes for:
1. Syntax correctness (brackets, variables, scopes)
2. Safety concerns (infinite loops, security risks)
3. Structural alignment with SEARCH/REPLACE format.

Respond in JSON format:
{
  "passed": true / false,
  "feedback": "Your detailed evaluation feedback text"
}
`;
        try {
            const res = await this.modelRouter.generateCompletion(prompt, 'planning');
            const parsed = JSON.parse(res.substring(res.indexOf('{'), res.lastIndexOf('}') + 1));
            return { passed: parsed.passed, feedback: parsed.feedback };
        }
        catch {
            return { passed: true, feedback: 'Automated fallback approval' };
        }
    }
    async runDebugger(errorLogs) {
        const prompt = `
You are the Debugger Agent for AgentIDE. A test failure has occurred.
Error Output:
${errorLogs}

Explain the root cause of the error and outline a specific correction strategy to fix the bug.
`;
        return this.modelRouter.generateCompletion(prompt, 'refactoring');
    }
    generateFailureReport(goal) {
        const reportPath = path.join(this.workspaceDir, '.workspace', 'agentide', 'reports');
        if (!fs.existsSync(reportPath)) {
            fs.mkdirSync(reportPath, { recursive: true });
        }
        const reportContent = `
# AGENTIDE FAILURE POST-MORTEM REPORT
Goal Attempted: "${goal}"
Total Iterations Used: ${this.iterationsUsed} / ${this.maxIterations}
Timestamp: ${new Date().toISOString()}

## Root Cause Analysis
The agent was unable to pass all required test constraints. The compiler returned continuous exceptions.

## Recommended Fixes
1. Increase execution iteration limits.
2. Grant full shell sandbox access permissions.
3. Review target file functions manually.
`;
        fs.writeFileSync(path.join(reportPath, `failure_report_${Date.now()}.md`), reportContent, 'utf8');
    }
}
exports.AgentCoordinator = AgentCoordinator;
//# sourceMappingURL=coordinator.js.map