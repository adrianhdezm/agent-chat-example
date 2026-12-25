import { z } from 'zod';

import { modelIdSchema } from './model.ts';

/** The agent runtimes a thread can run on. */
export const harnessIdSchema = z.enum(['claude', 'codex']);
export type HarnessId = z.infer<typeof harnessIdSchema>;

/** What each harness is called on the screen and in what the server says. */
export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/**
 * The answer of `GET /api/harnesses`: each harness, whether this server can run it, which needs its credentials, and the model its
 * agents run on when they name none; and the one whose built-in agent a new thread is with until its first message says otherwise.
 */
export const harnessesSchema = z.object({
  harnesses: z.array(z.object({ id: harnessIdSchema, isAvailable: z.boolean(), defaultModel: modelIdSchema })),
  defaultHarness: harnessIdSchema
});
export type Harnesses = z.infer<typeof harnessesSchema>;

/**
 * The body of `PATCH /api/harnesses/:id`: another model for its agents that name none, which has to be one of its own, or that new
 * threads are with it. That they are not is said by naming another.
 */
export const harnessChangesSchema = z.strictObject({ defaultModel: modelIdSchema, isDefault: z.literal(true) }).partial();
export type HarnessChanges = z.infer<typeof harnessChangesSchema>;
