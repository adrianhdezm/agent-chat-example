import { z } from 'zod';

import { effortSchema, modelIdSchema } from './model.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/**
 * What the client asks for over the WebSocket. Each command has an id the client makes, which the server gives back with what answers
 * it: a `command_rejected`, and for a `send` the `message_queued` and the `message_added` of its message.
 */
export const clientCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), commandId: z.uuid(), threadId: z.uuid() }),
  z.strictObject({
    type: z.literal('send'),
    commandId: z.uuid(),
    threadId: z.uuid(),
    content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
    /** The agent the thread is to be with; it can change only with the first message, and is refused if it differs later. */
    agentId: z.uuid().optional(),
    /**
     * The model the thread is to go on with, from the turn of this message: one of its harness's, or it is refused. With any message,
     * also a later one: the agent still knows what was said.
     */
    model: modelIdSchema.optional(),
    /** The effort the thread's model is to work with, from the turn of this message; with any message, as the model. */
    effort: effortSchema.optional()
  }),
  z.strictObject({ type: z.literal('stop'), commandId: z.uuid(), threadId: z.uuid() })
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;
