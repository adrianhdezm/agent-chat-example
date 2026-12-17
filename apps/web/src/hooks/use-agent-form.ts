import type { Agent } from '@cortex/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import { type Form, useForm } from '~/hooks/use-form';
import { type AgentFieldValues, fieldsOf, readFields } from '~/lib/agent-form';

/** The form that makes an agent, or changes the one given. */
export function useAgentForm(agent?: Agent): Form<AgentFieldValues> {
  const { harnesses, save } = useAgentList();
  return useForm(fieldsOf(agent, harnesses?.defaultHarness ?? 'claude'), async (fields) => {
    const input = readFields(fields);
    return typeof input === 'string' ? input : await save(input, agent?.id);
  });
}
