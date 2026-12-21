import { z } from 'zod';

/** The agent runtimes a thread can run on. */
export const harnessIdSchema = z.enum(['claude', 'codex']);
export type HarnessId = z.infer<typeof harnessIdSchema>;

/** What each harness is called on the screen and in what the server says. */
export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/**
 * The answer of `GET /api/harnesses`: each harness, and whether this server can run it, which needs its credentials; and the one whose
 * built-in agent a new thread is with until its first message says otherwise.
 */
export const harnessesSchema = z.object({
  harnesses: z.array(z.object({ id: harnessIdSchema, isAvailable: z.boolean() })),
  defaultHarness: harnessIdSchema
});
export type Harnesses = z.infer<typeof harnessesSchema>;
