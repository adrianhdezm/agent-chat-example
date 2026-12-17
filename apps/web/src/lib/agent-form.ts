import { type Agent, type HarnessId, MAX_INSTRUCTIONS_LENGTH, type NewAgent, newAgentSchema } from '@cortex/protocol';

/** An agent as the form shows it. */
export interface AgentFieldValues {
  readonly name: string;
  readonly harness: HarnessId;
  /** Empty for the harness's default. */
  readonly model: string;
  readonly instructions: string;
  readonly canWrite: boolean;
}

/** What the form starts from: an agent, or an empty one on the harness. */
export function fieldsOf(agent: Agent | undefined, harness: HarnessId): AgentFieldValues {
  return agent
    ? { name: agent.name, harness: agent.harness, model: agent.model ?? '', instructions: agent.instructions, canWrite: agent.canWrite }
    : { name: '', harness, model: '', instructions: '', canWrite: true };
}

const FIELD_ERROR: Record<keyof NewAgent, string> = {
  name: 'Give the agent a name of up to 50 characters.',
  harness: 'Pick what it runs on.',
  model: 'Write the model as its maker names it, without spaces.',
  canWrite: 'Say whether it can change files.',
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
