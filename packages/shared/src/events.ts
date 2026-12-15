import { z } from 'zod';

import { chatMessageSchema, toolInputSchema } from './chat.ts';

/** What the client sends over the WebSocket. */
export const clientEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), chatId: z.uuid() }),
  z.strictObject({ type: z.literal('chat'), chatId: z.uuid(), content: z.string().trim().min(1).max(100_000) })
]);
export type ClientEvent = z.infer<typeof clientEventSchema>;

/**
 * What the server sends over the WebSocket. `history` answers a `subscribe` and replaces what the client shows; the messages
 * and tool calls that follow add to it, until `result` ends the agent's turn. An `error` has no `chatId` when the request it
 * refuses could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({ type: z.literal('history'), chatId: z.uuid(), messages: z.array(chatMessageSchema) }),
  z.object({ type: z.literal('user_message'), chatId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('assistant_message'), chatId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('tool_use'), chatId: z.uuid(), toolName: z.string(), toolInput: toolInputSchema }),
  z.object({ type: z.literal('result'), chatId: z.uuid(), success: z.boolean() }),
  z.object({ type: z.literal('error'), chatId: z.uuid().nullable(), error: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
