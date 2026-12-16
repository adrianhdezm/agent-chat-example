import { useReducer } from 'react';

import type { Agent } from '@agent-chat/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import {
  type AgentFieldValues,
  type AgentFormState,
  agentFormReducer,
  fieldsOf,
  hasChanges,
  readFields,
  untouchedForm
} from '~/lib/agent-form';

interface AgentForm extends Pick<AgentFormState, 'status' | 'error'> {
  readonly fields: AgentFieldValues;
  /** Whether there is something to save. */
  readonly isChanged: boolean;
  readonly edit: (changes: Partial<AgentFieldValues>) => void;
  readonly discard: () => void;
  /** Saves the agent. Whether it is saved; the error says why when it is not. */
  readonly submit: () => Promise<boolean>;
}

/** The form that makes an agent, or changes the one given. What is not changed follows the agent, also when it is changed elsewhere. */
export function useAgentForm(agent?: Agent): AgentForm {
  const { harnesses, save } = useAgentList();
  const [{ changes, status, error }, dispatch] = useReducer(agentFormReducer, untouchedForm);
  const saved = fieldsOf(agent, harnesses?.defaultHarness ?? 'claude');
  const fields = { ...saved, ...changes };

  const submit = async (): Promise<boolean> => {
    if (status === 'saving') {
      return false;
    }
    const input = readFields(fields);
    if (typeof input === 'string') {
      dispatch({ type: 'refused', error: input });
      return false;
    }
    dispatch({ type: 'submitted' });
    const refusal = await save(input, agent?.id);
    dispatch(refusal === undefined ? { type: 'saved', changes } : { type: 'refused', error: refusal });
    return refusal === undefined;
  };

  return {
    fields,
    isChanged: hasChanges(saved, changes),
    status,
    error,
    edit: (next) => {
      dispatch({ type: 'edited', changes: next });
    },
    discard: () => {
      dispatch({ type: 'discarded' });
    },
    submit
  };
}
