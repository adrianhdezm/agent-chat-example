import { z } from 'zod';

import { harnessIdSchema } from './harness.ts';

/** The most characters an agent's instructions may have, once trimmed. */
export const MAX_INSTRUCTIONS_LENGTH = 20_000;

/** The body of `POST /api/agents`, and, with any of its fields, of `PATCH /api/agents/:id`. */
export const newAgentSchema = z.strictObject({
  name: z.string().trim().min(1).max(50),
  harness: harnessIdSchema,
  /** As the harness names it; null for the harness's own default. */
  model: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9][\w.:/@[\]-]*$/i, 'A model is named without spaces')
    .nullable(),
  /** What it is told about its work; empty for what every agent is told. */
  instructions: z.string().trim().max(MAX_INSTRUCTIONS_LENGTH)
});
export type NewAgent = z.infer<typeof newAgentSchema>;

/** Who a thread can be with: a harness, with a model and instructions of its own. */
export const agentSchema = z.object({
  id: z.uuid(),
  ...newAgentSchema.shape,
  /** Each harness as it is, which is always there and cannot be changed. */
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
