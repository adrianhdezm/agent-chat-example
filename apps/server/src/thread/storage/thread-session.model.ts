import type { z } from 'zod';

import type { saveThreadSessionInputSchema, selectThreadSessionSchema } from './thread-session.schema.ts';

/** The session a thread can continue, as it is saved. */
export type ThreadSessionModel = z.infer<typeof selectThreadSessionSchema>;
export type SaveThreadSessionInput = z.infer<typeof saveThreadSessionInputSchema>;
