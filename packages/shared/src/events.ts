import { z } from 'zod';

import { threadMessageSchema, toolInputSchema } from './thread.ts';

/** The most characters a message may have, once trimmed. The client checks it too: the server refuses a longer one unread. */
export const MAX_MESSAGE_LENGTH = 100_000;

/** What the client sends over the WebSocket. */
export const clientEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), threadId: z.uuid() }),
  z.strictObject({ type: z.literal('send'), threadId: z.uuid(), content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) }),
  z.strictObject({ type: z.literal('stop'), threadId: z.uuid() })
]);
export type ClientEvent = z.infer<typeof clientEventSchema>;

/** How a turn of the agent ended: `stopped` when someone asked it to. */
export const turnOutcomeSchema = z.enum(['completed', 'stopped', 'failed']);
export type TurnOutcome = z.infer<typeof turnOutcomeSchema>;

/**
 * What the server sends over the WebSocket. `history` answers a `subscribe`, says whether the agent is in the middle of a turn, and replaces what the client shows; the messages
 * and tool calls that follow add to it, until `result` ends the agent's turn. An `error` has no `threadId` when the request it
 * refuses could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({ type: z.literal('history'), threadId: z.uuid(), messages: z.array(threadMessageSchema), isWorking: z.boolean() }),
  z.object({ type: z.literal('user_message'), threadId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('assistant_message'), threadId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('tool_use'), threadId: z.uuid(), toolName: z.string(), toolInput: toolInputSchema }),
  z.object({ type: z.literal('result'), threadId: z.uuid(), outcome: turnOutcomeSchema }),
  z.object({ type: z.literal('error'), threadId: z.uuid().nullable(), error: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
