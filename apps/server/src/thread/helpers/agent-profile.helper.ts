import { effortSchema, isModelOf } from '@cortex/protocol';

import type { AgentMcpServer, AgentProfile } from '../../harness/harness.interface.ts';
import { toThreadSkill } from '../storage/thread-skill.mapper.ts';
import type { ThreadSkillModel } from '../storage/thread-skill.schema.ts';
import type { ThreadWorktreeModel } from '../storage/thread-worktree.schema.ts';
import type { ThreadModel } from '../storage/thread.schema.ts';
import { AGENT_INSTRUCTIONS, NETWORK_TEXT, REPOSITORIES_TEXT } from '../thread.constants.ts';

/** What a thread has besides its row that its agent is given: the skills it took, the MCP servers its agent has, and the worktrees in its folder. */
export interface ThreadEquipment {
  readonly skills: readonly ThreadSkillModel[];
  readonly mcpServers: readonly AgentMcpServer[];
  readonly repositories: readonly Pick<ThreadWorktreeModel, 'name' | 'setupCommand'>[];
}

/**
 * The agent of a thread for its harness: told what it is, what its commands cannot reach and which repositories it works on, and with
 * the skills the thread took and the MCP servers the agent has.
 * A thread goes on with the default once its model is no longer one of the harness's, and with the model's own effort once its
 * effort is none there is.
 */
export function toAgentProfile(
  { harness, model, effort, instructions }: ThreadModel,
  { skills, mcpServers, repositories }: ThreadEquipment
): AgentProfile {
  const folders = repositories
    .map(({ name, setupCommand }) => (setupCommand === null ? `- ${name}/` : `- ${name}/, set up already with: ${setupCommand}`))
    .join('\n');
  const told = [
    instructions || AGENT_INSTRUCTIONS,
    NETWORK_TEXT,
    ...(repositories.length === 0 ? [] : [`You work on these git repositories, in your folder:\n${folders}\n${REPOSITORIES_TEXT}`])
  ];
  return {
    model: model !== null && isModelOf(harness, model) ? model : null,
    effort: effortSchema.safeParse(effort).data ?? null,
    instructions: told.join('\n\n'),
    skills: skills.map(toThreadSkill),
    mcpServers
  };
}
