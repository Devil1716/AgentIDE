/*---------------------------------------------------------------------------------------------
 *  AgentIDE — AgentService Contribution
 *
 *  Registers the AgentService singleton into the VS Code workbench DI container.
 *  This file must be imported from:
 *    src/vs/workbench/workbench.common.main.ts
 *
 *  Add this line to that file (in the "workbench services" block):
 *    import 'vs/workbench/services/agentide/agentService.contribution';
 *---------------------------------------------------------------------------------------------*/

import { registerSingleton, InstantiationType } from 'vs/platform/instantiation/common/extensions';
import { IAgentService } from 'vs/platform/agent/common/agent';
import { AgentService } from 'vs/workbench/services/agentide/agentService';

registerSingleton(IAgentService, AgentService, InstantiationType.Eager);
