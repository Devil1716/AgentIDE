# Critical Code Changes to Make AgentIDE Interactive

This document contains all the code changes needed to make the IDE fully interactive. Implement these changes in order.

---

## 1. Add Proposal Approval Mechanism to Daemon

**File:** `packages/agent-core/src/daemon.ts`

**Add these properties to AgentDaemon class:**
```typescript
private pendingProposals = new Map<string, { resolve: (approved: boolean) => void; reject: (err: any) => void }>();
private proposalApprovalCallback?: (proposalId: string, diffBlock: string, targetFile: string) => Promise<boolean>;
```

**Add this method to AgentDaemon class:**
```typescript
public setProposalApprovalCallback(callback: (proposalId: string, diffBlock: string, targetFile: string) => Promise<boolean>): void {
	this.proposalApprovalCallback = callback;
}

public async waitForProposalApproval(proposalId: string, diffBlock: string, targetFile: string): Promise<boolean> {
	if (!this.proposalApprovalCallback) {
		// No callback set, auto-approve
		return true;
	}
	return this.proposalApprovalCallback(proposalId, diffBlock, targetFile);
}
```

**Add these endpoints in the start() method after the existing endpoints:**
```typescript
if (req.url === '/approve' && req.method === 'POST') {
	let body = '';
	req.on('data', chunk => body += chunk.toString());
	req.on('end', () => {
		try {
			const reqData = JSON.parse(body);
			const pending = this.pendingProposals.get(reqData.proposalId);
			if (pending) {
				this.pendingProposals.delete(reqData.proposalId);
				pending.resolve(true);
			}
			res.writeHead(200);
			res.end(JSON.stringify({ success: true }));
		} catch (e: any) {
			res.writeHead(400);
			res.end(JSON.stringify({ error: e.message }));
		}
	});
	return;
}

if (req.url === '/reject' && req.method === 'POST') {
	let body = '';
	req.on('data', chunk => body += chunk.toString());
	req.on('end', () => {
		try {
			const reqData = JSON.parse(body);
			const pending = this.pendingProposals.get(reqData.proposalId);
			if (pending) {
				this.pendingProposals.delete(reqData.proposalId);
				pending.resolve(false);
			}
			res.writeHead(200);
			res.end(JSON.stringify({ success: true }));
		} catch (e: any) {
			res.writeHead(400);
			res.end(JSON.stringify({ error: e.message }));
		}
	});
	return;
}
```

**Update constructor to pass daemon reference to coordinator:**
```typescript
constructor(
	private readonly port: number = 49000,
	private readonly workspaceDir: string,
	private readonly dbPath: string
) {
	this.coordinator = new AgentCoordinator(
		workspaceDir,
		dbPath,
		(status) => {
			this.currentStatus = status;
			this.broadcast('status', status);
		},
		(trace) => this.broadcast('trace', trace),
		(iter) => this.broadcast('iteration', iter),
		(binary, args) => this.executeTerminalCommandOnClient(binary, args),
		this  // Pass daemon reference
	);

	// Set up proposal approval callback
	this.setProposalApprovalCallback(async (proposalId, diffBlock, targetFile) => {
		return new Promise<boolean>((resolve, reject) => {
			// Emit proposal event to UI
			this.emitProposal({
				proposalId,
				targetFilePath: targetFile,
				diffBlock,
				linesAdded: (diffBlock.match(/^\+/gm) || []).length,
				linesRemoved: (diffBlock.match(/^-/gm) || []).length,
				requiresApproval: true
			});

			// Store pending promise
			this.pendingProposals.set(proposalId, { resolve, reject });

			// Timeout after 5 minutes
			setTimeout(() => {
				if (this.pendingProposals.has(proposalId)) {
					this.pendingProposals.delete(proposalId);
					resolve(false);
				}
			}, 300000);
		});
	});
}
```

---

## 2. Update AgentCoordinator to Support Proposal Approval

**File:** `packages/agent-core/src/coordinator.ts`

**Update constructor signature:**
```typescript
constructor(
	private readonly workspaceDir: string,
	private readonly dbPath: string,
	private readonly onStatusChange: (status: IAgentStatusEvent) => void,
	private readonly onTraceAdded: (trace: ITraceEvent) => void,
	private readonly onIterationStarted: (iter: IIterationEvent) => void,
	private readonly executeTerminalCommand?: (binary: string, args: string[]) => Promise<{ exitCode: number; stdout: string; stderr: string }>,
	private readonly daemon?: any  // Add daemon reference
) {
	this.toolRuntime = new ToolRuntime(workspaceDir, undefined, executeTerminalCommand);
	this.modelRouter = new ModelRouter(path.join(dbPath, 'benchmarks.db'));
}
```

**Add this method:**
```typescript
private async proposeChange(diffBlock: string, targetFile: string): Promise<boolean> {
	if (!this.daemon || !this.daemon.waitForProposalApproval) {
		// No daemon or approval mechanism, auto-approve
		return true;
	}

	const proposalId = 'prop_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
	const approved = await this.daemon.waitForProposalApproval(proposalId, diffBlock, targetFile);
	
	if (!approved) {
		this.onTraceAdded({ 
			type: 'edit', 
			title: 'Change Rejected', 
			description: `User rejected the proposed changes to ${targetFile}` 
		});
	}
	
	return approved;
}
```

**Update executeGoal() method - replace the diff application section:**

Find this code:
```typescript
// Step 3: Apply the diff
this.onStatusChange({ state: 'executing', currentStep: 'Applying code changes', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
const editRes = await this.toolRuntime.editFileDiff(targetFile, diffBlock);
```

Replace with:
```typescript
// Step 3: Propose change and wait for approval
const approved = await this.proposeChange(diffBlock, targetFile);

if (!approved) {
	// User rejected, retry with different approach
	lastError = 'User rejected the proposed changes';
	lastDebugFix = 'The user rejected the proposed implementation. Try a different approach or simpler solution.';
	continue;
}

// Step 4: Apply the diff after approval
this.onStatusChange({ state: 'executing', currentStep: 'Applying code changes', iterationsUsed: this.iterationsUsed, maxIterations: maxIter });
const editRes = await this.toolRuntime.editFileDiff(targetFile, diffBlock);
```

**Add method for model selection:**
```typescript
public updateModel(modelName: string): void {
	this.modelRouter.selectActiveModel(modelName);
}
```

---

## 3. Create Basic Agent Panel UI Extension

**File:** Create `vscode-source/src/vs/workbench/contrib/agentPanel/browser/agentPanel.ts`

```typescript
import { Disposable } from 'vs/base/common/lifecycle';
import { IViewDescriptorService } from 'vs/workbench/common/views';
import * as dom from 'vs/base/browser/dom';

export class AgentPanelView extends Disposable {
	private container: HTMLElement;
	private chatThread: HTMLElement;
	private inputField: HTMLInputElement;
	private eventSource: EventSource | null = null;

	constructor(container: HTMLElement) {
		super();
		this.container = container;
		
		// Create UI structure
		this.container.innerHTML = `
			<div class="agent-panel">
				<div class="chat-thread" role="log" aria-live="polite"></div>
				<div class="input-container">
					<input type="text" 
						   class="agent-input" 
						   placeholder="Ask the agent…" 
						   maxlength="4000" />
					<button class="send-btn">Send</button>
				</div>
			</div>
		`;

		this.chatThread = this.container.querySelector('.chat-thread')!;
		this.inputField = this.container.querySelector('.agent-input') as HTMLInputElement;
		const sendBtn = this.container.querySelector('.send-btn')!;

		// Set up event listeners
		sendBtn.addEventListener('click', () => this.sendMessage());
		this.inputField.addEventListener('keypress', (e) => {
			if (e.key === 'Enter') {
				this.sendMessage();
			}
		});

		// Connect to daemon
		this.connectToDeamon();
	}

	private connectToDeamon(): void {
		this.eventSource = new EventSource('http://localhost:49000/events');

		this.eventSource.onmessage = (event) => {
			const data = JSON.parse(event.data);
			this.handleEvent(data.type, data.data);
		};

		this.eventSource.onerror = (error) => {
			console.error('SSE connection error:', error);
			this.appendSystemMessage('Connection to agent daemon lost. Reconnecting...');
			setTimeout(() => this.connectToDeamon(), 5000);
		};
	}

	private handleEvent(type: string, data: any): void {
		switch (type) {
			case 'status':
				this.handleStatusEvent(data);
				break;
			case 'trace':
				this.handleTraceEvent(data);
				break;
			case 'proposal':
				this.handleProposalEvent(data);
				break;
			case 'tool_call':
				this.handleToolCallEvent(data);
				break;
			case 'iteration':
				this.handleIterationEvent(data);
				break;
			case 'finished':
				this.handleFinishedEvent(data);
				break;
		}
	}

	private handleStatusEvent(data: any): void {
		const statusText = `Status: ${data.state} (${data.iterationsUsed}/${data.maxIterations})`;
		if (data.currentStep) {
			this.appendSystemMessage(`${statusText} - ${data.currentStep}`);
		}
	}

	private handleTraceEvent(data: any): void {
		this.appendAgentMessage(`**${data.title}**\n${data.description}`);
		if (data.details) {
			this.appendAgentMessage(`\`\`\`\n${data.details}\n\`\`\``);
		}
	}

	private handleProposalEvent(data: any): void {
		const proposalDiv = document.createElement('div');
		proposalDiv.className = 'proposal-card';
		proposalDiv.innerHTML = `
			<div class="proposal-header">
				<span class="proposal-file">${data.targetFilePath}</span>
				<span class="proposal-stats">+${data.linesAdded} -${data.linesRemoved}</span>
			</div>
			<pre class="proposal-diff">${this.formatDiff(data.diffBlock)}</pre>
			<div class="proposal-actions">
				<button class="btn-approve" data-id="${data.proposalId}">✓ Apply</button>
				<button class="btn-reject" data-id="${data.proposalId}">✗ Reject</button>
			</div>
		`;

		const approveBtn = proposalDiv.querySelector('.btn-approve') as HTMLButtonElement;
		const rejectBtn = proposalDiv.querySelector('.btn-reject') as HTMLButtonElement;

		approveBtn.addEventListener('click', () => this.approveProposal(data.proposalId));
		rejectBtn.addEventListener('click', () => this.rejectProposal(data.proposalId));

		this.chatThread.appendChild(proposalDiv);
		this.scrollToBottom();
	}

	private formatDiff(diffBlock: string): string {
		return diffBlock.split('\n').map(line => {
			if (line.startsWith('+')) {
				return `<span class="diff-added">${line}</span>`;
			} else if (line.startsWith('-')) {
				return `<span class="diff-removed">${line}</span>`;
			}
			return line;
		}).join('\n');
	}

	private async approveProposal(proposalId: string): Promise<void> {
		await fetch('http://localhost:49000/approve', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ proposalId })
		});
		this.appendSystemMessage('Change approved and applied.');
	}

	private async rejectProposal(proposalId: string): Promise<void> {
		await fetch('http://localhost:49000/reject', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ proposalId })
		});
		this.appendSystemMessage('Change rejected.');
	}

	private handleToolCallEvent(data: any): void {
		this.appendAgentMessage(`🔧 Tool: ${data.toolName} (${data.duration || '...'}ms)`);
	}

	private handleIterationEvent(data: any): void {
		this.appendSystemMessage(`Iteration ${data.iteration} - ${data.isSuccess ? '✅ Success' : '⚠ Failed'}`);
	}

	private handleFinishedEvent(data: any): void {
		if (data.success) {
			this.appendSystemMessage('✅ Task completed successfully!');
		} else {
			this.appendSystemMessage('❌ Task failed.');
		}
	}

	private async sendMessage(): Promise<void> {
		const message = this.inputField.value.trim();
		if (!message) {
			this.appendSystemMessage('Please enter a message.');
			return;
		}

		this.appendUserMessage(message);
		this.inputField.value = '';

		try {
			await fetch('http://localhost:49000/start', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					goal: message,
					targetFile: 'app.py',
					maxIterations: 10
				})
			});
		} catch (error) {
			this.appendSystemMessage('Failed to send message to agent daemon.');
		}
	}

	private appendUserMessage(content: string): void {
		const msgDiv = document.createElement('div');
		msgDiv.className = 'message message-user';
		msgDiv.textContent = content;
		this.chatThread.appendChild(msgDiv);
		this.scrollToBottom();
	}

	private appendAgentMessage(content: string): void {
		const msgDiv = document.createElement('div');
		msgDiv.className = 'message message-agent';
		msgDiv.innerHTML = this.formatMarkdown(content);
		this.chatThread.appendChild(msgDiv);
		this.scrollToBottom();
	}

	private appendSystemMessage(content: string): void {
		const msgDiv = document.createElement('div');
		msgDiv.className = 'message message-system';
		msgDiv.textContent = content;
		this.chatThread.appendChild(msgDiv);
		this.scrollToBottom();
	}

	private formatMarkdown(text: string): string {
		// Simple markdown formatting
		return text
			.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
			.replace(/\*(.*?)\*/g, '<em>$1</em>')
			.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
			.replace(/`(.*?)`/g, '<code>$1</code>');
	}

	private scrollToBottom(): void {
		this.chatThread.scrollTop = this.chatThread.scrollHeight;
	}

	override dispose(): void {
		if (this.eventSource) {
			this.eventSource.close();
		}
		super.dispose();
	}
}
```

---

## 4. Add Agent Panel CSS

**File:** Create `vscode-source/src/vs/workbench/contrib/agentPanel/browser/media/agentPanel.css`

```css
.agent-panel {
	display: flex;
	flex-direction: column;
	height: 100%;
	background-color: var(--vscode-editor-background);
	color: var(--vscode-editor-foreground);
}

.chat-thread {
	flex: 1;
	overflow-y: auto;
	padding: 10px;
}

.message {
	margin-bottom: 12px;
	padding: 8px 12px;
	border-radius: 6px;
	max-width: 80%;
}

.message-user {
	background-color: var(--vscode-button-background);
	color: var(--vscode-button-foreground);
	margin-left: auto;
	text-align: right;
}

.message-agent {
	background-color: var(--vscode-input-background);
	border: 1px solid var(--vscode-input-border);
}

.message-system {
	background-color: var(--vscode-badge-background);
	color: var(--vscode-badge-foreground);
	text-align: center;
	margin-left: auto;
	margin-right: auto;
	font-size: 0.9em;
}

.input-container {
	display: flex;
	padding: 10px;
	border-top: 1px solid var(--vscode-panel-border);
	background-color: var(--vscode-panel-background);
}

.agent-input {
	flex: 1;
	padding: 8px 12px;
	border: 1px solid var(--vscode-input-border);
	background-color: var(--vscode-input-background);
	color: var(--vscode-input-foreground);
	border-radius: 4px;
	outline: none;
}

.agent-input:focus {
	border-color: var(--vscode-focusBorder);
	outline: 2px solid var(--vscode-focusBorder);
}

.send-btn {
	margin-left: 8px;
	padding: 8px 16px;
	background-color: var(--vscode-button-background);
	color: var(--vscode-button-foreground);
	border: none;
	border-radius: 4px;
	cursor: pointer;
}

.send-btn:hover {
	background-color: var(--vscode-button-hoverBackground);
}

.proposal-card {
	background-color: var(--vscode-editor-background);
	border: 2px solid var(--vscode-button-background);
	border-radius: 8px;
	padding: 12px;
	margin: 12px 0;
}

.proposal-header {
	display: flex;
	justify-content: space-between;
	margin-bottom: 8px;
	font-weight: bold;
}

.proposal-file {
	color: var(--vscode-textLink-foreground);
}

.proposal-stats {
	font-family: monospace;
}

.proposal-diff {
	background-color: var(--vscode-textCodeBlock-background);
	padding: 12px;
	border-radius: 4px;
	overflow-x: auto;
	font-family: monospace;
	font-size: 0.9em;
	white-space: pre;
}

.diff-added {
	color: #4ec9b0;
	background-color: rgba(78, 201, 176, 0.1);
}

.diff-removed {
	color: #f48771;
	background-color: rgba(244, 135, 113, 0.1);
}

.proposal-actions {
	display: flex;
	gap: 8px;
	margin-top: 12px;
}

.btn-approve {
	flex: 1;
	padding: 8px;
	background-color: var(--vscode-button-background);
	color: var(--vscode-button-foreground);
	border: none;
	border-radius: 4px;
	cursor: pointer;
	font-weight: bold;
}

.btn-approve:hover {
	background-color: var(--vscode-button-hoverBackground);
}

.btn-reject {
	flex: 1;
	padding: 8px;
	background-color: var(--vscode-input-background);
	color: var(--vscode-input-foreground);
	border: 1px solid var(--vscode-input-border);
	border-radius: 4px;
	cursor: pointer;
}

.btn-reject:hover {
	border-color: var(--vscode-errorForeground);
	color: var(--vscode-errorForeground);
}
```

---

## 5. Register the Agent Panel

**File:** Create `vscode-source/src/vs/workbench/contrib/agentPanel/browser/agentPanel.contribution.ts`

```typescript
import { localize } from 'vs/nls';
import { SyncDescriptor } from 'vs/platform/instantiation/common/descriptors';
import { Registry } from 'vs/platform/registry/common/platform';
import { IWorkbenchContributionsRegistry, Extensions as WorkbenchExtensions } from 'vs/workbench/common/contributions';
import { LifecyclePhase } from 'vs/workbench/services/lifecycle/common/lifecycle';
import { ViewPaneContainer } from 'vs/workbench/browser/parts/views/viewPaneContainer';
import { IViewContainersRegistry, Extensions as ViewExtensions, ViewContainerLocation, IViewsRegistry } from 'vs/workbench/common/views';
import { AgentPanelView } from './agentPanel';

const AGENT_PANEL_ID = 'workbench.view.agentPanel';

// Register view container
const viewContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: AGENT_PANEL_ID,
	title: localize('agentPanel', "Agent"),
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [AGENT_PANEL_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: AGENT_PANEL_ID,
	hideIfEmpty: false,
	order: 5,
}, ViewContainerLocation.Sidebar);

// Register view
Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: AGENT_PANEL_ID,
	name: localize('agentPanel', "Agent"),
	containerIcon: 'codicon-robot',
	canToggleVisibility: false,
	ctorDescriptor: new SyncDescriptor(AgentPanelView)
}], viewContainer);
```

---

## 6. Update ModelRouter for Model Selection

**File:** `packages/local-llm/src/router.ts`

**Add this property:**
```typescript
private activeModel: string = 'qwen2.5-coder:7b-instruct';
```

**Add this method:**
```typescript
public selectActiveModel(modelName: string): void {
	this.activeModel = modelName;
	console.log(`[ModelRouter] Active model set to: ${modelName}`);
}

public getActiveModel(): string {
	return this.activeModel;
}
```

---

## Implementation Order

1. **First:** Update Daemon (add approval endpoints + mechanism)
2. **Second:** Update AgentCoordinator (add proposeChange method)
3. **Third:** Create Agent Panel UI files
4. **Fourth:** Register Agent Panel contribution
5. **Fifth:** Update ModelRouter
6. **Finally:** Build and test

---

## Build & Run Commands

```powershell
# Build the IDE
cd vscode-source
npm install
npm run watch

# In separate terminal - Start Daemon
cd ..
npm run daemon

# In separate terminal - Launch IDE
cd vscode-source
.\scripts\code.bat
```

---

## Testing the Interactive Agent

1. Launch AgentIDE
2. Open the Agent panel (View → Agent or click robot icon in sidebar)
3. Type a goal: "Create a function to calculate fibonacci numbers"
4. Watch the agent work
5. When a code change proposal appears, click "Apply" or "Reject"
6. The agent will iterate until successful

---

This gives you a working interactive agent with approval flow!
