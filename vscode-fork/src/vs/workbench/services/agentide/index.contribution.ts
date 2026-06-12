/*---------------------------------------------------------------------------------------------
 *  AgentIDE — Service Registrations (all three platform services)
 *
 *  Import this SINGLE file from:
 *    src/vs/workbench/workbench.common.main.ts
 *
 *  in the "workbench services" section:
 *    import 'vs/workbench/services/agentide/index.contribution';
 *---------------------------------------------------------------------------------------------*/

import { registerSingleton, InstantiationType } from 'vs/platform/instantiation/common/extensions';

import { IAgentService   } from 'vs/platform/agent/common/agent';
import { ILLMService     } from 'vs/platform/llm/common/llm';
import { ITracesService  } from 'vs/platform/traces/common/traces';
import { IExecutionService } from 'vs/platform/execution/common/execution';

import { AgentService     } from 'vs/workbench/services/agentide/agentService';
import { LLMService       } from 'vs/workbench/services/agentide/llmService';
import { TracesService    } from 'vs/workbench/services/agentide/tracesService';
import { ExecutionService } from 'vs/workbench/services/agentide/executionService';

registerSingleton(IAgentService,    AgentService,    InstantiationType.Eager);
registerSingleton(ILLMService,      LLMService,      InstantiationType.Eager);
registerSingleton(ITracesService,   TracesService,   InstantiationType.Eager);
registerSingleton(IExecutionService, ExecutionService, InstantiationType.Eager);
