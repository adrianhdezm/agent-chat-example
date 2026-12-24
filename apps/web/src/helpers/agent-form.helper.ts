import {
  type Agent,
  type Effort,
  type HarnessId,
  MAX_AGENT_MCP_SERVERS,
  MAX_AGENT_SKILLS,
  MAX_INSTRUCTIONS_LENGTH,
  MODEL_EFFORT,
  type NewAgent,
  effortOn,
  modelIdSchema,
  newAgentSchema
} from '@cortex/protocol';

/** An agent as the form shows it. */
export interface AgentFieldValues {
  readonly name: string;
  readonly harness: HarnessId;
  /** Empty only before the server said which model its harness runs on. */
  readonly model: string;
  /** The effort that model works with; empty for a model that takes none. */
  readonly effort: string;
  readonly instructions: string;
  /** The skills it has, by id. */
  readonly skillIds: readonly string[];
  /** The MCP servers it has, by id. */
  readonly mcpServerIds: readonly string[];
}

/** The effort a model works with: the one asked for, or its own; empty for a model that takes none, and for none there is. */
export function effortFieldOf(model: string, asked: Effort | null = null): string {
  const known = modelIdSchema.safeParse(model);
  return known.success ? (effortOn(known.data, asked) ?? '') : '';
}

/** Whether the model takes an effort at all. */
export function takesEffort(model: string): boolean {
  const known = modelIdSchema.safeParse(model);
  return known.success && MODEL_EFFORT[known.data] !== null;
}

/**
 * What the form starts from: an agent, or an empty one on the harness. `harnessModel` is the model of an agent on its harness that
 * names none. The form shows the model and the effort it works with by name, and saves them with the rest.
 */
export function fieldsOf(agent: Agent | undefined, harness: HarnessId, harnessModel: string): AgentFieldValues {
  const model = agent?.model ?? harnessModel;
  const effort = effortFieldOf(model, agent?.effort ?? null);
  return agent
    ? {
        name: agent.name,
        harness: agent.harness,
        model,
        effort,
        instructions: agent.instructions,
        skillIds: agent.skillIds,
        mcpServerIds: agent.mcpServerIds
      }
    : { name: '', harness, model, effort, instructions: '', skillIds: [], mcpServerIds: [] };
}

const FIELD_ERROR: Record<keyof NewAgent, string> = {
  name: 'Give the agent a name of up to 50 characters.',
  harness: 'Pick what it runs on.',
  model: 'Pick one of the models.',
  effort: 'Pick one of the effort levels.',
  instructions: `The instructions are too long. The limit is ${MAX_INSTRUCTIONS_LENGTH.toLocaleString('en')} characters.`,
  skillIds: `An agent can have up to ${String(MAX_AGENT_SKILLS)} skills.`,
  mcpServerIds: `An agent can have up to ${String(MAX_AGENT_MCP_SERVERS)} MCP servers.`
};

/** The agent the form describes, or why it is none. */
export function readFields({ model, effort, ...fields }: AgentFieldValues): NewAgent | string {
  // An effort is only said for a model that takes one.
  const asked = effort === '' || !takesEffort(model) ? null : effort;
  const parsed = newAgentSchema.safeParse({ ...fields, model: model === '' ? null : model, effort: asked });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newAgentSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? FIELD_ERROR[field.data] : 'This agent cannot be saved.';
}
