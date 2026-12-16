import { type Agent, type HarnessId, MAX_INSTRUCTIONS_LENGTH, type NewAgent, newAgentSchema } from '@agent-chat/protocol';

/** An agent as the form shows it. */
export interface AgentFieldValues {
  readonly name: string;
  readonly harness: HarnessId;
  /** Empty for the harness's default. */
  readonly model: string;
  readonly instructions: string;
}

/** What was changed in the form, apart from the agent, which can be changed elsewhere in the meantime. */
export interface AgentFormState {
  readonly changes: Partial<AgentFieldValues>;
  /** `saved` until something is changed again. */
  readonly status: 'editing' | 'saving' | 'saved';
  readonly error: string | null;
}

export type AgentFormAction =
  | { readonly type: 'edited'; readonly changes: Partial<AgentFieldValues> }
  | { readonly type: 'discarded' }
  | { readonly type: 'submitted' }
  | { readonly type: 'saved'; readonly changes: Partial<AgentFieldValues> }
  | { readonly type: 'refused'; readonly error: string };

export const untouchedForm: AgentFormState = { changes: {}, status: 'editing', error: null };

/** The changes that are not in the saved ones: what was typed while they were being saved. */
function changesSince({ name, harness, model, instructions }: Partial<AgentFieldValues>, saved: Partial<AgentFieldValues>) {
  return {
    ...(name === undefined || name === saved.name ? {} : { name }),
    ...(harness === undefined || harness === saved.harness ? {} : { harness }),
    ...(model === undefined || model === saved.model ? {} : { model }),
    ...(instructions === undefined || instructions === saved.instructions ? {} : { instructions })
  };
}

export function agentFormReducer(state: AgentFormState, action: AgentFormAction): AgentFormState {
  switch (action.type) {
    case 'edited':
      // What was wrong may be right by now; saving says so if it is not.
      return { changes: { ...state.changes, ...action.changes }, status: state.status === 'saving' ? 'saving' : 'editing', error: null };
    case 'discarded':
      return untouchedForm;
    case 'submitted':
      return { ...state, status: 'saving', error: null };
    case 'saved': {
      const changes = changesSince(state.changes, action.changes);
      return { changes, status: hasChanges({}, changes) ? 'editing' : 'saved', error: null };
    }
    case 'refused':
      return { ...state, status: 'editing', error: action.error };
  }
}

/** Whether saving the changes would change anything. */
export function hasChanges(saved: Partial<AgentFieldValues>, changes: Partial<AgentFieldValues>): boolean {
  return Object.keys(changesSince(changes, saved)).length > 0;
}

/** What the form starts from: an agent, or an empty one on the harness. */
export function fieldsOf(agent: Agent | undefined, harness: HarnessId): AgentFieldValues {
  return agent
    ? { name: agent.name, harness: agent.harness, model: agent.model ?? '', instructions: agent.instructions }
    : { name: '', harness, model: '', instructions: '' };
}

const FIELD_ERROR: Record<keyof NewAgent, string> = {
  name: 'Give the agent a name of up to 50 characters.',
  harness: 'Pick what it runs on.',
  model: 'Write the model as its maker names it, without spaces.',
  instructions: `The instructions are too long. The limit is ${MAX_INSTRUCTIONS_LENGTH.toLocaleString('en')} characters.`
};

/** The agent the form describes, or why it is none. */
export function readFields({ model, ...fields }: AgentFieldValues): NewAgent | string {
  const parsed = newAgentSchema.safeParse({ ...fields, model: model.trim() === '' ? null : model });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newAgentSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? FIELD_ERROR[field.data] : 'This agent cannot be saved.';
}
