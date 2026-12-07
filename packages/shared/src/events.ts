import { z } from 'zod';

import { taskMessageSchema } from './task.ts';

/** What the client sends over the WebSocket. */
export const clientEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('subscribe'), taskId: z.uuid() }),
  z.strictObject({ type: z.literal('send'), taskId: z.uuid(), content: z.string().trim().min(1).max(100_000) }),
  z.strictObject({ type: z.literal('stop'), taskId: z.uuid() })
]);
export type ClientEvent = z.infer<typeof clientEventSchema>;

/**
 * What the server sends over the WebSocket. `history` answers a `subscribe` and replaces what the client shows;
 * `message` adds one entry. The agent's words arrive as they are written: a `message` with the first of them, a
 * `text_delta` for each piece to append, and a `message_updated` with the whole text at the end. `message_updated` replaces
 * an entry, also when a tool call ends. `result` ends the agent's turn, with the reason when it failed. An `error` refuses
 * what the client asked for and has no `taskId` when the request could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({ type: z.literal('history'), taskId: z.uuid(), messages: z.array(taskMessageSchema), isRunning: z.boolean() }),
  z.object({ type: z.literal('message'), taskId: z.uuid(), message: taskMessageSchema }),
  z.object({ type: z.literal('text_delta'), taskId: z.uuid(), messageId: z.uuid(), delta: z.string() }),
  z.object({ type: z.literal('message_updated'), taskId: z.uuid(), message: taskMessageSchema }),
  z.object({ type: z.literal('result'), taskId: z.uuid(), error: z.string().nullable() }),
  z.object({ type: z.literal('error'), taskId: z.uuid().nullable(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
