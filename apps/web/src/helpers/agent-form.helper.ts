import { type Agent, type HarnessId, MAX_INSTRUCTIONS_LENGTH, type NewAgent, newAgentSchema } from '@cortex/protocol';

/** An agent as the form shows it. */
export interface AgentFieldValues {
  readonly name: string;
  readonly harness: HarnessId;
  /** Empty only before the server said which model its harness runs on. */
  readonly model: string;
  readonly instructions: string;
}

/**
 * What the form starts from: an agent, or an empty one on the harness. `harnessModel` is the model of an agent on its harness that
 * names none, which the form shows by its name and saves with the rest.
 */
export function fieldsOf(agent: Agent | undefined, harness: HarnessId, harnessModel: string): AgentFieldValues {
  return agent
    ? { name: agent.name, harness: agent.harness, model: agent.model ?? harnessModel, instructions: agent.instructions }
    : { name: '', harness, model: harnessModel, instructions: '' };
}

const FIELD_ERROR: Record<keyof NewAgent, string> = {
  name: 'Give the agent a name of up to 50 characters.',
  harness: 'Pick what it runs on.',
  model: 'Pick one of the models.',
  instructions: `The instructions are too long. The limit is ${MAX_INSTRUCTIONS_LENGTH.toLocaleString('en')} characters.`
};

/** The agent the form describes, or why it is none. */
export function readFields({ model, ...fields }: AgentFieldValues): NewAgent | string {
  const parsed = newAgentSchema.safeParse({ ...fields, model: model === '' ? null : model });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newAgentSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? FIELD_ERROR[field.data] : 'This agent cannot be saved.';
}
