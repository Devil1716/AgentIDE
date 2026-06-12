/*---------------------------------------------------------------------------------------------
 *  AgentIDE — Agent Contribution (UPDATED)
 *
 *  Registers three VS Code ViewPanes in a single Activity Bar entry:
 *    1. Autonomous Coding Agent   — main prompt + trace feed
 *    2. Iteration Viewer          — chronological loop attempts
 *    3. Benchmark Runner          — 10-problem evaluation suite
 *
 *  Also registers Command Palette actions + keybindings.
 *---------------------------------------------------------------------------------------------*/

import { Registry } from '../../../../platform/registry/common/platform.js';
import {
	Extensions as ViewExtensions,
	IViewsRegistry,
	IViewContainersRegistry,
	IViewDescriptor,
	ViewContainerLocation
} from '../../../common/views.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { AgentViewPane } from './agentView.js';
import { AgentIterationViewPane } from './agentIterationView.js';
import { AgentBenchmarkViewPane } from './agentBenchmarkView.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { localize } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IAgentService } from '../../../../platform/agent/common/agent.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';

// ── Container & View IDs ──────────────────────────────────────────────────────

const VIEW_CONTAINER_ID  = 'workbench.view.container.agent';
const VIEW_AGENT_ID      = 'workbench.view.agent';
const VIEW_ITERATION_ID  = 'workbench.view.agent.iterations';
const VIEW_BENCHMARK_ID  = 'workbench.view.agent.benchmark';

// ── 1. Activity Bar container ─────────────────────────────────────────────────

const viewContainersRegistry = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry);
const agentViewContainer = viewContainersRegistry.registerViewContainer({
	id: VIEW_CONTAINER_ID,
	title: { value: localize('agent', 'Agent'), original: 'Agent' },
	icon: Codicon.sparkle,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [VIEW_CONTAINER_ID, { mergeViewWithContainer: true }]),
	storageId: VIEW_CONTAINER_ID,
	order: 5
}, ViewContainerLocation.Sidebar);

// ── 2. Register all three Views inside the container ──────────────────────────

const viewsRegistry = Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry);

const agentViewDescriptor: IViewDescriptor = {
	id: VIEW_AGENT_ID,
	name: { value: localize('agentPanel', 'Autonomous Coding Agent'), original: 'Autonomous Coding Agent' },
	containerIcon: Codicon.sparkle,
	ctorDescriptor: new SyncDescriptor(AgentViewPane),
	canToggleVisibility: false,
	canMoveView: false,
	order: 1,
	// Default collapsed height ~40% of container
	weight: 40
};

const iterViewDescriptor: IViewDescriptor = {
	id: VIEW_ITERATION_ID,
	name: { value: localize('iterationViewer', 'Iteration Viewer'), original: 'Iteration Viewer' },
	containerIcon: Codicon.history,
	ctorDescriptor: new SyncDescriptor(AgentIterationViewPane),
	canToggleVisibility: true,
	canMoveView: false,
	order: 2,
	weight: 35
};

const benchViewDescriptor: IViewDescriptor = {
	id: VIEW_BENCHMARK_ID,
	name: { value: localize('benchmarkRunner', 'Benchmark Runner'), original: 'Benchmark Runner' },
	containerIcon: Codicon.beaker,
	ctorDescriptor: new SyncDescriptor(AgentBenchmarkViewPane),
	canToggleVisibility: true,
	canMoveView: false,
	order: 3,
	weight: 25
};

viewsRegistry.registerViews([agentViewDescriptor, iterViewDescriptor, benchViewDescriptor], agentViewContainer);

// ── 3. Command Palette actions ────────────────────────────────────────────────

/** Ctrl+Shift+A — Focus Agent panel */
class FocusAgentPanelAction extends Action2 {
	constructor() {
		super({
			id: 'agent.focus',
			title: { value: localize('focusAgent', 'AgentIDE: Focus Agent Panel'), original: 'AgentIDE: Focus Agent Panel' },
			f1: true,
			keybinding: {
				primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyA,
				weight: KeybindingWeight.WorkbenchContrib
			}
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const commandService = accessor.get(ICommandService);
		await commandService.executeCommand(`${VIEW_AGENT_ID}.focus`);
	}
}

/** Ctrl+Shift+I — Focus Iteration Viewer */
class FocusIterationViewerAction extends Action2 {
	constructor() {
		super({
			id: 'agent.focusIterations',
			title: { value: localize('focusIterations', 'AgentIDE: Focus Iteration Viewer'), original: 'AgentIDE: Focus Iteration Viewer' },
			f1: true,
			keybinding: {
				primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyI,
				weight: KeybindingWeight.WorkbenchContrib
			}
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const commandService = accessor.get(ICommandService);
		await commandService.executeCommand(`${VIEW_ITERATION_ID}.focus`);
	}
}

/** Ctrl+Shift+B — Focus Benchmark Runner */
class FocusBenchmarkRunnerAction extends Action2 {
	constructor() {
		super({
			id: 'agent.focusBenchmark',
			title: { value: localize('focusBenchmark', 'AgentIDE: Focus Benchmark Runner'), original: 'AgentIDE: Focus Benchmark Runner' },
			f1: true,
			keybinding: {
				primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyB,
				weight: KeybindingWeight.WorkbenchContrib
			}
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const commandService = accessor.get(ICommandService);
		await commandService.executeCommand(`${VIEW_BENCHMARK_ID}.focus`);
	}
}

/** Toggle cloud model mode */
class ToggleCloudModelsAction extends Action2 {
	constructor() {
		super({
			id: 'agent.toggleCloud',
			title: { value: localize('toggleCloud', 'AgentIDE: Toggle Local-Only / Allow Cloud Models'), original: 'AgentIDE: Toggle Local-Only / Allow Cloud Models' },
			f1: true
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const commandService = accessor.get(ICommandService);
		await commandService.executeCommand('workbench.action.openSettings', 'agentide.ai.allowCloudModels');
	}
}

/** Cancel the running agent task */
class CancelAgentTaskAction extends Action2 {
	constructor() {
		super({
			id: 'agent.cancelTask',
			title: { value: localize('cancelAgentTask', 'AgentIDE: Cancel Running Agent Task'), original: 'AgentIDE: Cancel Running Agent Task' },
			f1: true,
			keybinding: {
				primary: KeyMod.CtrlCmd | KeyCode.Escape,
				weight: KeybindingWeight.WorkbenchContrib
			}
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const agentService = accessor.get(IAgentService);
		agentService.cancelTask('current');
	}
}

registerAction2(FocusAgentPanelAction);
registerAction2(FocusIterationViewerAction);
registerAction2(FocusBenchmarkRunnerAction);
registerAction2(ToggleCloudModelsAction);
registerAction2(CancelAgentTaskAction);
