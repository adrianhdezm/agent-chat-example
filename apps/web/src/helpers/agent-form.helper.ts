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

import { t } from '~/i18n/i18n';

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

/** Why the agent cannot be saved, by the field that is wrong. */
function errorAt(field: keyof NewAgent): string {
  switch (field) {
    case 'name':
      return t('agents.nameError');
    case 'harness':
      return t('agents.harnessError');
    case 'model':
      return t('agents.modelError');
    case 'effort':
      return t('agents.effortError');
    case 'instructions':
      return t('agents.instructionsError', { limit: MAX_INSTRUCTIONS_LENGTH });
    case 'skillIds':
      return t('agents.skillsError', { limit: MAX_AGENT_SKILLS });
    case 'mcpServerIds':
      return t('agents.serversError', { limit: MAX_AGENT_MCP_SERVERS });
  }
}

/** The agent the form describes, or why it is none. */
export function readFields({ model, effort, ...fields }: AgentFieldValues): NewAgent | string {
  // An effort is only said for a model that takes one.
  const asked = effort === '' || !takesEffort(model) ? null : effort;
  const parsed = newAgentSchema.safeParse({ ...fields, model: model === '' ? null : model, effort: asked });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newAgentSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? errorAt(field.data) : t('agents.otherError');
}
