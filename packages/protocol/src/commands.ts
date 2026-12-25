import { z } from 'zod';

import { effortSchema, modelIdSchema } from './model.ts';
import { MAX_MESSAGE_FILES } from './thread-file.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/**
 * What the client asks for over the WebSocket. Each command has an id the client makes, which the server gives back with what answers
 * it: a `command_rejected`, and for a `send` the `message_queued` and the `message_added` of its message.
 *
 * A `look` says that the page of a client went out of sight, or is back: what the agent finishes is only seen by a client that looks.
 *
 * A `rewind` takes a message of the user's and everything after it out of the thread, for the agent too: it goes on from what was
 * said before. The files it changed since stay as they are. Only between turns: while the agent works it is refused.
 *
 * An `update_skills` has the thread take the skills of its agent again, as they are by now, for its next turn on: the list of threads
 * says what they are. It too is refused while the agent works, and before the first message, which has the thread take them
 * anyway.
 *
 * A `send_now` and an `unqueue` are about a message that waits for the agent's turn to end, which they name by the id of its
 * `send`. The first has it go to the agent in the turn under way: at once while the agent uses a tool, as a `message_added`, and
 * else with the next tool it uses, or as the next turn when the turn ends first; until then a `queue_changed` says it is next. The
 * second takes it out of the queue, which a `queue_changed` says, and its files out of the thread unless they are kept. Neither is refused for a message that waits no longer: its turn
 * has started by then, as its `message_added` said.
 */
export const clientCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('subscribe'),
    commandId: z.uuid(),
    threadId: z.uuid(),
    /** False when the client's page is out of sight as it opens the thread, which then is not seen; it is otherwise. */
    isLooking: z.boolean().optional()
  }),
  z.strictObject({ type: z.literal('look'), commandId: z.uuid(), threadId: z.uuid(), isLooking: z.boolean() }),
  z
    .strictObject({
      type: z.literal('send'),
      commandId: z.uuid(),
      threadId: z.uuid(),
      /** Can be empty for a message with files. */
      content: z.string().trim().max(MAX_MESSAGE_LENGTH),
      /** The files that go with it, which were uploaded to the thread and went with no other message, or with the one this takes the place of. */
      fileIds: z.array(z.uuid()).max(MAX_MESSAGE_FILES).optional(),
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
    })
    .refine(({ content, fileIds = [] }) => content !== '' || fileIds.length > 0),
  z.strictObject({ type: z.literal('rewind'), commandId: z.uuid(), threadId: z.uuid(), messageId: z.uuid() }),
  z.strictObject({ type: z.literal('update_skills'), commandId: z.uuid(), threadId: z.uuid() }),
  z.strictObject({ type: z.literal('send_now'), commandId: z.uuid(), threadId: z.uuid(), sendId: z.uuid() }),
  z.strictObject({
    type: z.literal('unqueue'),
    commandId: z.uuid(),
    threadId: z.uuid(),
    sendId: z.uuid(),
    /** Has its files stay, for the message to be sent again in another wording. */
    keepFiles: z.boolean().optional()
  }),
  z.strictObject({ type: z.literal('stop'), commandId: z.uuid(), threadId: z.uuid() })
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;
