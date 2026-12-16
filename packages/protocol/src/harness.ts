import { z } from 'zod';

/** The agent runtimes a thread can run on. */
export const harnessIdSchema = z.enum(['claude']);
export type HarnessId = z.infer<typeof harnessIdSchema>;
