import { ViewPane, IViewPaneOptions } from '../../../browser/parts/views/viewPane.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IViewDescriptorService } from '../../../common/views.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IAgentService, IAgentStatus } from '../../../../platform/agent/common/agent.js';
import { ILLMService } from '../../../../platform/llm/common/llm.js';
import { ITracesService, ITraceNode, IIterationStep } from '../../../../platform/traces/common/traces.js';
import { IExecutionService, IWorkspacePermissions } from '../../../../platform/execution/common/execution.js';
import { EventType, addDisposableListener } from '../../../../base/browser/dom.js';
import * as dom from '../../../../base/browser/dom.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';

export class AgentViewPane extends ViewPane {

	private container!: HTMLElement;
	private startButton!: HTMLButtonElement;
	private promptInput!: HTMLTextAreaElement;
	private modelSelect!: HTMLSelectElement;
	private permissionsContainer!: HTMLElement;
	private statusPanel!: HTMLElement;
	private tracesList!: HTMLElement;

	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@ITelemetryService telemetryService: ITelemetryService,
		@IHoverService hoverService: IHoverService,
		@IAgentService private readonly agentService: IAgentService,
		@ILLMService private readonly llmService: ILLMService,
		@ITracesService private readonly tracesService: ITracesService,
		@IExecutionService executionService: IExecutionService
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, telemetryService, hoverService);
		void executionService;
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		this.container = dom.append(container, dom.$('.agent-view-container'));

		// Inject Premium styling directly
		this.injectStyles();

		// Render UI sections
		this.renderPanelHeader();
		this.renderModelSelector();
		this.renderPermissions();
		this.renderPromptInput();
		this.renderStatusPanel();
		this.renderTracesSection();

		// Wire up listeners
		this._register(this.agentService.onDidChangeStatus(e => this.updateStatus(e)));
		this._register(this.tracesService.onDidAddTrace(node => this.appendTraceNode(node)));
		this._register(this.tracesService.onDidStartIteration(step => this.appendIterationStep(step)));

		this.loadInitialData();
	}

	private injectStyles(): void {
		const style = document.createElement('style');
		style.textContent = `
			.agent-view-container {
				display: flex;
				flex-direction: column;
				height: 100%;
				padding: 14px;
				font-family: var(--vscode-font-family, 'Segoe UI', system-ui);
				color: var(--vscode-foreground, #cccccc);
				background: linear-gradient(180deg, rgba(30,30,40,0.15) 0%, rgba(10,10,15,0.05) 100%);
				overflow-y: auto;
			}
			.agent-header {
				display: flex;
				align-items: center;
				justify-content: space-between;
				margin-bottom: 16px;
			}
			.agent-title {
				font-size: 16px;
				font-weight: 700;
				letter-spacing: 0.5px;
				background: linear-gradient(90deg, #60c5fa 0%, #a07cf8 100%);
				-webkit-background-clip: text;
				-webkit-text-fill-color: transparent;
			}
			.mode-badge {
				background: rgba(96, 197, 250, 0.1);
				color: #60c5fa;
				border: 1px solid rgba(96, 197, 250, 0.2);
				font-size: 10px;
				padding: 2px 6px;
				border-radius: 4px;
				font-weight: 600;
			}
			.form-group {
				display: flex;
				flex-direction: column;
				margin-bottom: 14px;
			}
			.form-label {
				font-size: 11px;
				font-weight: 600;
				text-transform: uppercase;
				color: rgba(255, 255, 255, 0.45);
				margin-bottom: 6px;
				letter-spacing: 0.8px;
			}
			.form-select, .form-textarea {
				background: rgba(255, 255, 255, 0.04);
				border: 1px solid rgba(255, 255, 255, 0.08);
				border-radius: 6px;
				color: #ffffff;
				padding: 8px 10px;
				font-size: 13px;
				outline: none;
				transition: border 0.2s, background 0.2s;
			}
			.form-select:focus, .form-textarea:focus {
				border-color: rgba(160, 124, 248, 0.5);
				background: rgba(255, 255, 255, 0.07);
			}
			.permissions-grid {
				display: grid;
				grid-template-columns: repeat(2, 1fr);
				gap: 8px;
				background: rgba(255, 255, 255, 0.02);
				border: 1px solid rgba(255, 255, 255, 0.05);
				border-radius: 6px;
				padding: 10px;
			}
			.permission-item {
				display: flex;
				align-items: center;
				font-size: 11px;
				cursor: pointer;
			}
			.permission-item input {
				margin-right: 6px;
				accent-color: #a07cf8;
			}
			.form-textarea {
				resize: none;
				height: 80px;
				font-family: inherit;
			}
			.start-btn {
				background: linear-gradient(90deg, #7c4dff 0%, #651fff 100%);
				color: #ffffff;
				border: none;
				border-radius: 6px;
				padding: 10px 14px;
				font-size: 13px;
				font-weight: 600;
				cursor: pointer;
				transition: transform 0.1s, opacity 0.2s;
				box-shadow: 0 4px 12px rgba(124, 77, 255, 0.3);
			}
			.start-btn:hover {
				opacity: 0.95;
			}
			.start-btn:active {
				transform: scale(0.98);
			}
			.status-panel {
				background: rgba(0, 0, 0, 0.25);
				border: 1px solid rgba(255, 255, 255, 0.06);
				border-radius: 8px;
				padding: 12px;
				margin-top: 14px;
				display: none;
			}
			.status-title {
				font-size: 12px;
				font-weight: 700;
				margin-bottom: 6px;
				display: flex;
				align-items: center;
				color: #a07cf8;
			}
			.status-row {
				display: flex;
				justify-content: space-between;
				font-size: 11px;
				margin-top: 4px;
				color: rgba(255,255,255,0.6);
			}
			.status-value {
				font-family: monospace;
				color: #60c5fa;
			}
			.traces-title {
				margin-top: 20px;
				margin-bottom: 8px;
				font-size: 12px;
				font-weight: 700;
			}
			.traces-list {
				display: flex;
				flex-direction: column;
				gap: 8px;
			}
			.trace-card {
				background: rgba(255, 255, 255, 0.03);
				border: 1px solid rgba(255, 255, 255, 0.05);
				border-radius: 6px;
				padding: 8px 10px;
				font-size: 12px;
				border-left: 3px solid #60c5fa;
			}
			.trace-card.attempt {
				border-left-color: #a07cf8;
				background: rgba(160, 124, 248, 0.03);
			}
			.trace-card.success {
				border-left-color: #4caf50;
				background: rgba(76, 175, 80, 0.04);
			}
			.trace-card.failure {
				border-left-color: #f44336;
				background: rgba(244, 67, 54, 0.04);
			}
			.trace-time {
				font-size: 10px;
				color: rgba(255, 255, 255, 0.3);
				float: right;
			}
			.trace-details {
				font-family: monospace;
				font-size: 11px;
				background: rgba(0,0,0,0.3);
				padding: 6px;
				border-radius: 4px;
				margin-top: 6px;
				overflow-x: auto;
				white-space: pre;
				color: #a5d6a7;
			}
		`;
		document.head.appendChild(style);
	}

	private renderPanelHeader(): void {
		const header = dom.append(this.container, dom.$('.agent-header'));
		const title = dom.append(header, dom.$('.agent-title'));
		title.textContent = 'AGENTIDE';

		const badge = dom.append(header, dom.$('.mode-badge'));
		badge.textContent = 'Local Only Mode';
	}

	private async renderModelSelector(): Promise<void> {
		const group = dom.append(this.container, dom.$('.form-group'));
		const label = dom.append(group, dom.$('label.form-label'));
		label.textContent = 'Select Reasoning Engine';

		this.modelSelect = dom.append(group, dom.$('select.form-select'));

		// Pull active models from LLM Platform Service
		const models = await this.llmService.getAvailableModels();
		if (models.length === 0) {
			const opt = dom.append(this.modelSelect, dom.$('option')) as HTMLOptionElement;
			opt.value = 'default';
			opt.textContent = 'DeepSeek Coder (Auto-Discovered)';
		} else {
			for (const m of models) {
				const opt = dom.append(this.modelSelect, dom.$('option')) as HTMLOptionElement;
				opt.value = m.id;
				opt.textContent = `${m.name} (${m.provider})`;
			}
		}
	}

	private renderPermissions(): void {
		const group = dom.append(this.container, dom.$('.form-group'));
		const label = dom.append(group, dom.$('label.form-label'));
		label.textContent = 'Agent Workspace Permissions';

		this.permissionsContainer = dom.append(group, dom.$('.permissions-grid'));

		const perms = [
			{ key: 'workspace_read', label: 'File Read', checked: true },
			{ key: 'workspace_write', label: 'File Edit/Write', checked: true },
			{ key: 'shell_execute', label: 'Shell Sandbox', checked: true },
			{ key: 'git_commit', label: 'Git Operations', checked: true },
			{ key: 'internet_access', label: 'External Internet', checked: false }
		];

		for (const p of perms) {
			const item = dom.append(this.permissionsContainer, dom.$('label.permission-item'));
			const check = dom.append(item, dom.$('input')) as HTMLInputElement;
			check.type = 'checkbox';
			check.checked = p.checked;
			check.dataset['perm'] = p.key;

			const txt = dom.append(item, dom.$('span'));
			txt.textContent = p.label;
		}
	}

	private renderPromptInput(): void {
		const group = dom.append(this.container, dom.$('.form-group'));
		const label = dom.append(group, dom.$('label.form-label'));
		label.textContent = 'What should the agent build?';

		this.promptInput = dom.append(group, dom.$('textarea.form-textarea')) as HTMLTextAreaElement;
		this.promptInput.placeholder = 'e.g., "Build BFS in Python and run full verification suite"';

		this.startButton = dom.append(this.container, dom.$('button.start-btn')) as HTMLButtonElement;
		this.startButton.textContent = 'Launch Coding Agent';

		this._register(addDisposableListener(this.startButton, EventType.CLICK, () => this.onLaunchClicked()));
	}

	private renderStatusPanel(): void {
		this.statusPanel = dom.append(this.container, dom.$('.status-panel'));
	}

	private renderTracesSection(): void {
		const title = dom.append(this.container, dom.$('.traces-title'));
		title.textContent = 'Execution Traces';

		this.tracesList = dom.append(this.container, dom.$('.traces-list'));
	}

	private async loadInitialData(): Promise<void> {
		const status = await this.agentService.getStatus();
		this.updateStatus(status);
	}

	private onLaunchClicked(): void {
		const goal = this.promptInput.value.trim();
		if (!goal) return;

		// Extract permissions checkboxes
		const checkboxes = this.permissionsContainer.querySelectorAll('input');
		const permissions: Partial<IWorkspacePermissions> = {};
		checkboxes.forEach(cb => {
			const key = (cb as HTMLInputElement).dataset['perm'] as keyof IWorkspacePermissions;
			if (key) {
				permissions[key] = (cb as HTMLInputElement).checked;
			}
		});

		this.startButton.disabled = true;
		this.startButton.textContent = 'Running Agent Loop...';

		this.agentService.startTask({
			goal,
			permissions: permissions as IWorkspacePermissions,
			maxIterations: 15,
			maxRuntimeMs: 300000 // 5 minutes
		}).then(() => {
			this.promptInput.value = '';
		}).catch(err => {
			console.error(err);
			this.startButton.disabled = false;
			this.startButton.textContent = 'Launch Coding Agent';
		});
	}

	private updateStatus(status: IAgentStatus): void {
		if (status.state === 'idle') {
			this.statusPanel.style.display = 'none';
			this.startButton.disabled = false;
			this.startButton.textContent = 'Launch Coding Agent';
			return;
		}

		this.statusPanel.style.display = 'block';
		this.statusPanel.textContent = '';

		const title = dom.append(this.statusPanel, dom.$('.status-title'));
		title.textContent = `Active Loop: ${status.state.toUpperCase()}`;

		const addRow = (labelName: string, val: string) => {
			const row = dom.append(this.statusPanel, dom.$('.status-row'));
			dom.append(row, dom.$('span')).textContent = labelName;
			const valSpan = dom.append(row, dom.$('span.status-value'));
			valSpan.textContent = val;
		};

		addRow('Iterations Used', `${status.iterationsUsed} / ${status.maxIterations}`);
		addRow('Runtime Elapsed', `${Math.round(status.runtimeUsedMs / 1000)}s / ${status.maxRuntimeMs / 1000}s`);
		if (status.currentStep) {
			addRow('Current Step', status.currentStep);
		}
	}

	private appendTraceNode(node: ITraceNode): void {
		const card = dom.append(this.tracesList, dom.$('.trace-card'));
		if (node.type === 'success') card.classList.add('success');
		if (node.type === 'failure') card.classList.add('failure');

		const time = dom.append(card, dom.$('span.trace-time'));
		time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

		const title = dom.append(card, dom.$('strong'));
		title.textContent = `[${node.type.toUpperCase()}] ${node.title}`;

		const desc = dom.append(card, dom.$('div'));
		desc.textContent = node.description;

		if (node.details) {
			const details = dom.append(card, dom.$('pre.trace-details'));
			details.textContent = node.details;
		}

		this.tracesList.scrollTop = this.tracesList.scrollHeight;
	}

	private appendIterationStep(step: IIterationStep): void {
		const card = dom.append(this.tracesList, dom.$('.trace-card.attempt'));
		
		const time = dom.append(card, dom.$('span.trace-time'));
		time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

		const title = dom.append(card, dom.$('strong'));
		title.textContent = `ATTEMPT ${step.iteration}`;

		const plan = dom.append(card, dom.$('div'));
		plan.textContent = `Plan: ${step.plan}`;

		if (step.codeChanges) {
			dom.append(card, dom.$('strong')).textContent = 'Applied Code Diff:';
			const diff = dom.append(card, dom.$('pre.trace-details'));
			diff.textContent = step.codeChanges;
		}

		if (step.testOutput) {
			dom.append(card, dom.$('strong')).textContent = 'Execution / Test Output:';
			const output = dom.append(card, dom.$('pre.trace-details'));
			output.textContent = step.testOutput;
		}

		if (!step.isSuccess && step.repairStrategy) {
			const strategy = dom.append(card, dom.$('div', { style: 'color: #ff9100; margin-top: 6px; font-weight: 600;' }));
			strategy.textContent = `Self-Correction Strategy: ${step.repairStrategy}`;
		}

		this.tracesList.scrollTop = this.tracesList.scrollHeight;
	}
}
