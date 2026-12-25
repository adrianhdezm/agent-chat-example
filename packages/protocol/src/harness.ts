import { z } from 'zod';

import { modelIdSchema } from './model.ts';

/** The agent runtimes a thread can run on. */
export const harnessIdSchema = z.enum(['claude', 'codex']);
export type HarnessId = z.infer<typeof harnessIdSchema>;

/** What each harness is called on the screen and in what the server says. */
export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/**
 * How the login of a harness stands. `not_set_up` has none, `refused` one that its maker or gateway does not take, and `ready` one
 * that it does. `checking` has one that nobody has tried yet, as when the server has just started, and `unverified` one that could not
 * be tried, as without a network: it may work.
 */
export const harnessStatusSchema = z.enum(['checking', 'ready', 'unverified', 'refused', 'not_set_up']);
export type HarnessStatus = z.infer<typeof harnessStatusSchema>;

/** Whether nothing can run on a harness until someone has logged it in. */
export function needsSetup(status: HarnessStatus): boolean {
  return status === 'not_set_up' || status === 'refused';
}

/** A harness: how its login stands, the model its agents run on when they name none, and the folder it keeps its files in. */
export const harnessSchema = z.object({
  id: harnessIdSchema,
  status: harnessStatusSchema,
  defaultModel: modelIdSchema,
  home: z.string()
});
export type Harness = z.infer<typeof harnessSchema>;

/**
 * The answer of `GET /api/harnesses`, and of `POST /api/harnesses/check` once each login was tried again: every harness, and the one
 * whose built-in agent a new thread is with until its first message says otherwise.
 */
export const harnessesSchema = z.object({
  harnesses: z.array(harnessSchema),
  defaultHarness: harnessIdSchema
});
export type Harnesses = z.infer<typeof harnessesSchema>;

/**
 * The body of `PATCH /api/harnesses/:id`: another model for its agents that name none, which has to be one of its own, or that new
 * threads are with it. That they are not is said by naming another.
 */
export const harnessChangesSchema = z.strictObject({ defaultModel: modelIdSchema, isDefault: z.literal(true) }).partial();
export type HarnessChanges = z.infer<typeof harnessChangesSchema>;
