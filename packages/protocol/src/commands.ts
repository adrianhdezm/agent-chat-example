import { z } from 'zod';

import { effortSchema, modelIdSchema } from './model.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/**
 * What the client asks for over the WebSocket. Each command has an id the client makes, which the server gives back with what answers
 * it: a `command_rejected`, and for a `send` the `message_queued` and the `message_added` of its message.
 *
 * A `rewind` takes a message of the user's and everything after it out of the thread, for the agent too: it goes on from what was
 * said before. The files it changed since stay as they are. Only between turns: while the agent works it is refused.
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
    effort: effortSchema.optional(),
    /**
     * The message of the user's that this one takes the place of: the thread is rewound to it first, as a `rewind` does, and all of
     * it is refused when that cannot be.
     */
    rewindTo: z.uuid().optional()
  }),
  z.strictObject({ type: z.literal('rewind'), commandId: z.uuid(), threadId: z.uuid(), messageId: z.uuid() }),
  z.strictObject({ type: z.literal('stop'), commandId: z.uuid(), threadId: z.uuid() })
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;
