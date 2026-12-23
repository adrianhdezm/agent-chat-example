import type { Agent } from '@cortex/protocol';

import { type Form, useForm } from '~/hooks/use-form';
import { useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The skills of an agent, as the only thing a form changes: all there is to change of a built-in one. */
export interface AgentSkillValues {
  readonly skillIds: readonly string[];
}

/** The form that changes the skills of the agent given, and nothing else of it. */
export function useAgentSkillsForm({ id, skillIds }: Pick<Agent, 'id' | 'skillIds'>): Form<AgentSkillValues> {
  const { change } = useAgentListActions();
  return useForm<AgentSkillValues>({ skillIds }, async (fields) => {
    const result = await change(id, { skillIds: [...fields.skillIds] });
    return result.ok ? undefined : result.message;
  });
}
