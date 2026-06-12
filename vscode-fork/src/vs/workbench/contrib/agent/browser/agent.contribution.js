"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const platform_1 = require("vs/platform/registry/common/platform");
const views_1 = require("vs/workbench/common/views");
const descriptors_1 = require("vs/platform/instantiation/common/descriptors");
const viewPaneContainer_1 = require("vs/workbench/browser/parts/views/viewPaneContainer");
const agentView_1 = require("vs/workbench/contrib/agent/browser/agentView");
const codicons_1 = require("vs/base/common/codicons");
const nls_1 = require("vs/nls");
const actions_1 = require("vs/platform/actions/common/actions");
const agent_1 = require("vs/platform/agent/common/agent");
const keybindingsRegistry_1 = require("vs/platform/keybinding/common/keybindingsRegistry");
const keyCodes_1 = require("vs/base/common/keyCodes");
// 1. Define View Container ID and View ID
const VIEW_CONTAINER_ID = 'workbench.view.container.agent';
const VIEW_ID = 'workbench.view.agent';
// 2. Register View Container in Activity Bar
const viewContainersRegistry = platform_1.Registry.as(views_1.Extensions.ViewContainersRegistry);
const agentViewContainer = viewContainersRegistry.registerViewContainer({
    id: VIEW_CONTAINER_ID,
    title: (0, nls_1.localize)('agent', "Agent"),
    icon: codicons_1.Codicon.sparkle, // Beautiful sparkles icon for AI Agent
    ctorDescriptor: new descriptors_1.SyncDescriptor(viewPaneContainer_1.ViewPaneContainer, [VIEW_CONTAINER_ID, { mergeViewWithContainer: true }]),
    storageId: VIEW_CONTAINER_ID,
    alwaysVisible: true
}, views_1.ViewContainerLocation.Sidebar);
// 3. Register Sidebar View inside View Container
const viewsRegistry = platform_1.Registry.as(views_1.Extensions.ViewsRegistry);
const agentViewDescriptor = {
    id: VIEW_ID,
    name: (0, nls_1.localize)('agentPanel', "Autonomous Coding Agent"),
    containerIcon: codicons_1.Codicon.sparkle,
    ctorDescriptor: new descriptors_1.SyncDescriptor(agentView_1.AgentViewPane),
    canToggleVisibility: false,
    canMoveView: false,
    order: 1,
    focusCommand: { id: 'agent.focus' }
};
viewsRegistry.registerViews([agentViewDescriptor], agentViewContainer);
// 4. Register Workbench Commands in Command Palette
class StartAgentTaskAction extends actions_1.Action2 {
    constructor() {
        super({
            id: 'agent.startTask',
            title: { value: (0, nls_1.localize)('startAgentTask', "AgentIDE: Start Autonomous Task"), original: 'AgentIDE: Start Autonomous Task' },
            f1: true, // Show in Command Palette
            keybinding: {
                primary: keyCodes_1.KeyMod.CtrlCmd | keyCodes_1.KeyMod.Shift | keyCodes_1.KeyCode.KeyA,
                weight: keybindingsRegistry_1.KeybindingWeight.WorkbenchContrib
            }
        });
    }
    async run(accessor) {
        const agentService = accessor.get(agent_1.IAgentService);
        // Prompt user using native quick input or workbench triggers
        console.log('Prompting user to start task...');
    }
}
class ToggleCloudModelsAction extends actions_1.Action2 {
    constructor() {
        super({
            id: 'agent.toggleCloud',
            title: { value: (0, nls_1.localize)('toggleCloud', "AgentIDE: Toggle Local-Only / Allow Cloud Models"), original: 'AgentIDE: Toggle Local-Only / Allow Cloud Models' },
            f1: true
        });
    }
    async run(accessor) {
        // Toggles settings and updates status panel
    }
}
(0, actions_1.registerAction2)(StartAgentTaskAction);
(0, actions_1.registerAction2)(ToggleCloudModelsAction);
//# sourceMappingURL=agent.contribution.js.map