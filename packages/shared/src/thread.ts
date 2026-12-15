import { z } from 'zod';

export const threadSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Thread = z.infer<typeof threadSchema>;

/** What was said in a thread. Tool calls are only sent live, as `tool_use` events, and are not kept. */
export const threadMessageSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  timestamp: z.iso.datetime()
});
export type ThreadMessage = z.infer<typeof threadMessageSchema>;

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** The body of `POST /api/threads`. */
export const createThreadSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
