import { z } from 'zod';

import { branchNameSchema } from './github.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/** What the client asks for over the WebSocket. */
export const clientCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), threadId: z.uuid() }),
  z.strictObject({
    type: z.literal('send'),
    threadId: z.uuid(),
    content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
    /** The agent the thread is to be with; it can change only with the first message, and is refused if it differs later. */
    agentId: z.uuid().optional(),
    /** The environment the thread is to be in, by the same rule. */
    environmentId: z.uuid().optional(),
    /**
     * A branch that exists, for an environment with repositories; a new one when left out. By the same rule. When another thread is on it,
     * this one shares its files.
     */
    branch: branchNameSchema.optional()
  }),
  z.strictObject({ type: z.literal('stop'), threadId: z.uuid() })
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;
