import { z } from 'zod';

import { harnessIdSchema } from './harness.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/** What the client asks for over the WebSocket. */
export const clientCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), threadId: z.uuid() }),
  z.strictObject({
    type: z.literal('send'),
    threadId: z.uuid(),
    content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
    /** The harness the thread is to run on; it can change only with the first message, and is refused if it differs later. */
    harness: harnessIdSchema.optional()
  }),
  z.strictObject({ type: z.literal('stop'), threadId: z.uuid() })
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;
