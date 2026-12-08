import { z } from 'zod';

import { conversationMessageSchema } from './conversation.ts';

/** What the client sends over the WebSocket. */
export const clientEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), conversationId: z.uuid() }),
  z.strictObject({ type: z.literal('send'), conversationId: z.uuid(), content: z.string().trim().min(1).max(100_000) }),
  z.strictObject({ type: z.literal('stop'), conversationId: z.uuid() })
]);
export type ClientEvent = z.infer<typeof clientEventSchema>;

/**
 * What the server sends over the WebSocket. `history` answers a `subscribe` and replaces what the client shows;
 * `message` adds one entry. The agent's words arrive as they are written: a `message` with the first of them, a
 * `text_delta` for each piece to append, and a `message_updated` with the whole text at the end. `message_updated` replaces
 * an entry, also when a tool call ends. `result` ends the agent's turn, with the reason when it failed. An `error` refuses
 * what the client asked for and has no `conversationId` when the request could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({ type: z.literal('history'), conversationId: z.uuid(), messages: z.array(conversationMessageSchema), isRunning: z.boolean() }),
  z.object({ type: z.literal('message'), conversationId: z.uuid(), message: conversationMessageSchema }),
  z.object({ type: z.literal('text_delta'), conversationId: z.uuid(), messageId: z.uuid(), delta: z.string() }),
  z.object({ type: z.literal('message_updated'), conversationId: z.uuid(), message: conversationMessageSchema }),
  z.object({ type: z.literal('result'), conversationId: z.uuid(), error: z.string().nullable() }),
  z.object({ type: z.literal('error'), conversationId: z.uuid().nullable(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
