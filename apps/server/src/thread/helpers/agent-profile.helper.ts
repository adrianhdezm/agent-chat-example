import { effortSchema, isModelOf } from '@cortex/protocol';

import type { AgentMcpServer, AgentProfile } from '../../harness/harness.interface.ts';
import { toThreadSkill } from '../storage/thread-skill.mapper.ts';
import type { ThreadSkillModel } from '../storage/thread-skill.schema.ts';
import type { ThreadModel } from '../storage/thread.schema.ts';
import { AGENT_INSTRUCTIONS, NETWORK_TEXT } from '../thread.constants.ts';

/**
 * The agent of a thread for its harness: told what it is, then what its commands cannot reach, and with the skills the thread
 * took and the MCP servers the agent has.
 * A thread goes on with the default once its model is no longer one of the harness's, and with the model's own effort once its
 * effort is none there is.
 */
export function toAgentProfile(
  { harness, model, effort, instructions }: ThreadModel,
  skills: readonly ThreadSkillModel[],
  mcpServers: readonly AgentMcpServer[]
): AgentProfile {
  return {
    model: model !== null && isModelOf(harness, model) ? model : null,
    effort: effortSchema.safeParse(effort).data ?? null,
    instructions: `${instructions || AGENT_INSTRUCTIONS}\n\n${NETWORK_TEXT}`,
    skills: skills.map(toThreadSkill),
    mcpServers
  };
}
