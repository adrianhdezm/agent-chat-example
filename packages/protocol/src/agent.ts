import { z } from 'zod';

import { harnessIdSchema } from './harness.ts';
import { effortSchema, isModelOf, modelIdSchema } from './model.ts';

/** The most characters an agent's instructions may have, once trimmed. */
export const MAX_INSTRUCTIONS_LENGTH = 20_000;
/** The most skills an agent may have. */
export const MAX_AGENT_SKILLS = 30;
/** The most MCP servers an agent may have. */
export const MAX_AGENT_MCP_SERVERS = 20;

const agentFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(50),
  harness: harnessIdSchema,
  /** One of the harness's in `MODELS`; null for the harness's own default. */
  model: modelIdSchema.nullable(),
  /** The effort asked of its model; null for the model's own. `effortOn` says which the model works with. */
  effort: effortSchema.nullable(),
  /** What it is told about its work; empty for what every agent is told. */
  instructions: z.string().trim().max(MAX_INSTRUCTIONS_LENGTH),
  /** The skills it has, by id. A thread takes what each of them says by then, with its first message. */
  skillIds: z.array(z.uuid()).max(MAX_AGENT_SKILLS),
  /** The MCP servers it has, by id. Its threads have those it has now, also the ones that have begun. */
  mcpServerIds: z.array(z.uuid()).max(MAX_AGENT_MCP_SERVERS)
});

/** The body of `POST /api/agents`. */
export const newAgentSchema = agentFieldsSchema.refine(({ harness, model }) => model === null || isModelOf(harness, model), {
  path: ['model'],
  error: 'The model is not one of the harness'
});
export type NewAgent = z.infer<typeof newAgentSchema>;

/** The body of `PATCH /api/agents/:id`: what changes. Whether its model fits its harness can depend on what is saved. */
export const agentChangesSchema = agentFieldsSchema.partial();
export type AgentChanges = z.infer<typeof agentChangesSchema>;

/** Who a thread can be with: a harness, with a model and instructions of its own. */
export const agentSchema = z.object({
  id: z.uuid(),
  ...agentFieldsSchema.shape,
  /** Each harness as it is, which is always there. Only its skills and its MCP servers can be changed. */
  isBuiltIn: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Agent = z.infer<typeof agentSchema>;

/**
 * The agent a thread is with, as it was when the thread began: one that was changed or deleted since stays here as it was. Its
 * instructions stay on the server.
 */
export const threadAgentSchema = agentSchema.pick({ id: true, name: true, harness: true });
export type ThreadAgent = z.infer<typeof threadAgentSchema>;
