/*---------------------------------------------------------------------------------------------
 *  AgentIDE — Iteration Viewer Panel
 *
 *  Renders a chronological, collapsible list of every attempt the agent made:
 *    • Generated / applied code diff
 *    • Execution stdout + stderr
 *    • Error analysis
 *    • Self-correction strategy
 *
 *  Registered as a second ViewPane inside the same Agent ViewContainer so it
 *  lives directly below the main Agent control panel in the sidebar.
 *---------------------------------------------------------------------------------------------*/

import { ViewPane, IViewPaneOptions } from 'vs/workbench/browser/parts/views/viewPane';
import { IKeybindingService } from 'vs/platform/keybinding/common/keybinding';
import { IContextMenuService } from 'vs/platform/contextview/browser/contextMenu';
import { IConfigurationService } from 'vs/platform/configuration/common/configuration';
import { IInstantiationService } from 'vs/platform/instantiation/common/instantiation';
import { IViewDescriptorService } from 'vs/workbench/common/views';
import { IOpenerService } from 'vs/platform/opener/common/opener';
import { IThemeService } from 'vs/platform/theme/common/themeService';
import { ITracesService, IIterationStep } from 'vs/platform/traces/common/traces';
import * as dom from 'vs/base/browser/dom';

export class AgentIterationViewPane extends ViewPane {

	private container!: HTMLElement;
	private iterationsContainer!: HTMLElement;
	private emptyStateEl!: HTMLElement;
	private iterationCount = 0;

	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@ITracesService private readonly tracesService: ITracesService
	) {
		super(options, keybindingService, contextMenuService, configurationService, instantiationService, viewDescriptorService, openerService, themeService);
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		this.container = dom.append(container, dom.$('.iter-view-root'));
		this.injectStyles();
		this.renderHeader();
		this.emptyStateEl = dom.append(this.container, dom.$('.iter-empty-state'));
		this.emptyStateEl.textContent = 'No iterations yet. Launch the agent from the Agent panel above.';
		this.iterationsContainer = dom.append(this.container, dom.$('.iter-list'));

		this._register(this.tracesService.onDidStartIteration(step => this.appendIteration(step)));
	}

	// ── Premium dark styles ────────────────────────────────────────────────────

	private injectStyles(): void {
		const existing = document.getElementById('agentide-iter-styles');
		if (existing) return;
		const style = document.createElement('style');
		style.id = 'agentide-iter-styles';
		style.textContent = `
			.iter-view-root {
				display: flex;
				flex-direction: column;
				height: 100%;
				padding: 12px;
				font-family: var(--vscode-font-family, 'Segoe UI', system-ui);
				color: var(--vscode-foreground, #cccccc);
				overflow-y: auto;
			}
			.iter-header {
				display: flex;
				align-items: center;
				gap: 8px;
				margin-bottom: 14px;
			}
			.iter-header-title {
				font-size: 13px;
				font-weight: 700;
				background: linear-gradient(90deg, #a07cf8, #60c5fa);
				-webkit-background-clip: text;
				-webkit-text-fill-color: transparent;
			}
			.iter-count-badge {
				background: rgba(160, 124, 248, 0.15);
				border: 1px solid rgba(160, 124, 248, 0.3);
				color: #a07cf8;
				font-size: 10px;
				font-weight: 700;
				padding: 2px 7px;
				border-radius: 10px;
			}
			.iter-empty-state {
				font-size: 12px;
				color: rgba(255, 255, 255, 0.3);
				text-align: center;
				padding: 24px 12px;
				line-height: 1.6;
			}
			.iter-list {
				display: flex;
				flex-direction: column;
				gap: 10px;
			}
			.iter-card {
				border-radius: 8px;
				overflow: hidden;
				border: 1px solid rgba(255, 255, 255, 0.07);
				background: rgba(255, 255, 255, 0.025);
				transition: border-color 0.2s;
			}
			.iter-card:hover {
				border-color: rgba(160, 124, 248, 0.35);
			}
			.iter-card.success {
				border-left: 3px solid #4caf50;
			}
			.iter-card.failure {
				border-left: 3px solid #f44336;
			}
			.iter-card.pending {
				border-left: 3px solid #ff9100;
			}
			.iter-card-header {
				display: flex;
				align-items: center;
				justify-content: space-between;
				padding: 9px 12px;
				cursor: pointer;
				background: rgba(255, 255, 255, 0.03);
				user-select: none;
			}
			.iter-card-header:hover {
				background: rgba(255, 255, 255, 0.06);
			}
			.iter-card-title {
				font-size: 12px;
				font-weight: 700;
				display: flex;
				align-items: center;
				gap: 8px;
			}
			.iter-status-dot {
				width: 8px;
				height: 8px;
				border-radius: 50%;
				flex-shrink: 0;
			}
			.iter-status-dot.success { background: #4caf50; box-shadow: 0 0 6px rgba(76, 175, 80, 0.5); }
			.iter-status-dot.failure { background: #f44336; box-shadow: 0 0 6px rgba(244, 67, 54, 0.5); }
			.iter-status-dot.pending { background: #ff9100; box-shadow: 0 0 6px rgba(255, 145, 0, 0.5); }
			.iter-timestamp {
				font-size: 10px;
				color: rgba(255, 255, 255, 0.3);
			}
			.iter-card-body {
				padding: 10px 12px;
				display: none;
				flex-direction: column;
				gap: 10px;
			}
			.iter-card-body.expanded {
				display: flex;
			}
			.iter-section-label {
				font-size: 10px;
				font-weight: 700;
				text-transform: uppercase;
				letter-spacing: 0.8px;
				color: rgba(255, 255, 255, 0.45);
				margin-bottom: 4px;
			}
			.iter-code-block {
				background: rgba(0, 0, 0, 0.4);
				border: 1px solid rgba(255, 255, 255, 0.06);
				border-radius: 5px;
				padding: 8px 10px;
				font-family: 'Cascadia Code', 'Fira Code', 'Consolas', monospace;
				font-size: 11px;
				line-height: 1.5;
				overflow-x: auto;
				white-space: pre;
				color: #ce9178;
				max-height: 220px;
				overflow-y: auto;
			}
			.iter-code-block.output {
				color: #a5d6a7;
			}
			.iter-code-block.error {
				color: #f48771;
			}
			.iter-strategy-pill {
				display: inline-flex;
				align-items: center;
				background: rgba(255, 145, 0, 0.1);
				border: 1px solid rgba(255, 145, 0, 0.25);
				border-radius: 4px;
				padding: 5px 9px;
				font-size: 11px;
				color: #ff9100;
				line-height: 1.4;
			}
			.iter-plan-text {
				font-size: 12px;
				line-height: 1.6;
				color: rgba(255, 255, 255, 0.7);
				padding: 6px 8px;
				background: rgba(255, 255, 255, 0.025);
				border-radius: 4px;
				border-left: 2px solid rgba(96, 197, 250, 0.4);
			}
			.chevron {
				font-size: 10px;
				color: rgba(255, 255, 255, 0.4);
				transition: transform 0.2s;
			}
			.chevron.open {
				transform: rotate(90deg);
			}
		`;
		document.head.appendChild(style);
	}

	// ── Render header ──────────────────────────────────────────────────────────

	private renderHeader(): void {
		const header = dom.append(this.container, dom.$('.iter-header'));
		dom.append(header, dom.$('.iter-header-title')).textContent = 'Iteration Viewer';
		this.iterCountBadge = dom.append(header, dom.$('.iter-count-badge'));
		this.updateCountBadge();
	}

	private iterCountBadge!: HTMLElement;

	private updateCountBadge(): void {
		this.iterCountBadge.textContent = `${this.iterationCount} attempts`;
	}

	// ── Append a new iteration card ───────────────────────────────────────────

	private appendIteration(step: IIterationStep): void {
		this.iterationCount++;
		this.updateCountBadge();
		this.emptyStateEl.style.display = 'none';

		const statusClass = step.isSuccess ? 'success' : (step.repairStrategy ? 'failure' : 'pending');
		const card = dom.append(this.iterationsContainer, dom.$(`.iter-card.${statusClass}`));

		// ── Header (always visible, clickable to expand) ──────────────────────
		const cardHeader = dom.append(card, dom.$('.iter-card-header'));
		const titleGroup = dom.append(cardHeader, dom.$('.iter-card-title'));

		const dot = dom.append(titleGroup, dom.$('.iter-status-dot'));
		dot.classList.add(statusClass);

		titleGroup.appendChild(document.createTextNode(`Attempt ${step.iteration} — ${step.isSuccess ? '✓ SUCCEEDED' : '✗ FAILED'}`));

		const chevron = dom.append(cardHeader, dom.$('.chevron'));
		chevron.textContent = '▶';

		const ts = dom.append(cardHeader, dom.$('.iter-timestamp'));
		ts.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

		// ── Body (collapsible) ────────────────────────────────────────────────
		const body = dom.append(card, dom.$('.iter-card-body'));

		// Plan
		if (step.plan) {
			dom.append(body, dom.$('.iter-section-label')).textContent = 'Agent Plan';
			const planEl = dom.append(body, dom.$('.iter-plan-text'));
			planEl.textContent = step.plan;
		}

		// Code diff
		if (step.codeChanges) {
			dom.append(body, dom.$('.iter-section-label')).textContent = 'Applied Code Diff';
			const codeEl = dom.append(body, dom.$('.iter-code-block'));
			codeEl.textContent = step.codeChanges;
		}

		// Execution output
		if (step.testOutput) {
			dom.append(body, dom.$('.iter-section-label')).textContent = 'Execution / Test Output';
			const outEl = dom.append(body, dom.$('.iter-code-block.output'));
			outEl.textContent = step.testOutput;
		}

		// Self-correction strategy
		if (!step.isSuccess && step.repairStrategy) {
			dom.append(body, dom.$('.iter-section-label')).textContent = 'Self-Correction Strategy';
			const strategy = dom.append(body, dom.$('.iter-strategy-pill'));
			strategy.textContent = step.repairStrategy;
		}

		// Toggle expand / collapse
		cardHeader.addEventListener('click', () => {
			const isOpen = body.classList.toggle('expanded');
			chevron.classList.toggle('open', isOpen);
		});

		// Auto-expand the latest card
		body.classList.add('expanded');
		chevron.classList.add('open');

		// Scroll to latest
		card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	}
}
