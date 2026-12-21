import type { Agent } from '@cortex/protocol';

import { type AgentFieldValues, fieldsOf, readFields } from '~/helpers/agent-form.helper';
import { type Form, useForm } from '~/hooks/use-form';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The form that makes an agent, or changes the one given. */
export function useAgentForm(agent?: Agent): Form<AgentFieldValues> {
  const { harnesses } = useAgentList();
  const { save } = useAgentListActions();
  return useForm(fieldsOf(agent, harnesses?.defaultHarness ?? 'claude'), async (fields) => {
    const input = readFields(fields);
    if (typeof input === 'string') {
      return input;
    }
    const result = await save(input, agent?.id);
    return result.ok ? undefined : result.message;
  });
}
