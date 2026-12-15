import { z } from 'zod';

export const chatSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Chat = z.infer<typeof chatSchema>;

/** What was said in a chat. Tool calls are only sent live, as `tool_use` events, and are not kept. */
export const chatMessageSchema = z.object({
  id: z.uuid(),
  chatId: z.uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  timestamp: z.iso.datetime()
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** The body of `POST /api/chats`. */
export const createChatSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
