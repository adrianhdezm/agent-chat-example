import type { Agent } from '@cortex/protocol';

import { type Form, useForm } from '~/hooks/use-form';
import { useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The skills and the MCP servers of an agent, as the only things a form changes: all there is to change of a built-in one. */
export interface AgentToolValues {
  readonly skillIds: readonly string[];
  readonly mcpServerIds: readonly string[];
}

/** The form that changes the skills and the MCP servers of the agent given, and nothing else of it. */
export function useAgentToolsForm({ id, skillIds, mcpServerIds }: Pick<Agent, 'id' | 'skillIds' | 'mcpServerIds'>): Form<AgentToolValues> {
  const { change } = useAgentListActions();
  return useForm<AgentToolValues>({ skillIds, mcpServerIds }, async (fields) => {
    const result = await change(id, { skillIds: [...fields.skillIds], mcpServerIds: [...fields.mcpServerIds] });
    return result.ok ? undefined : result.message;
  });
}
