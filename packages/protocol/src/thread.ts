import { z } from 'zod';

import { tokenUsageSchema } from './turn.ts';

export const threadSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The tokens of every turn that has ended in it. */
  usage: tokenUsageSchema,
  /** Whether its agent is on a turn; otherwise it waits for a message. */
  isWorking: z.boolean()
});
export type Thread = z.infer<typeof threadSchema>;

/** What was said in a thread. Tool calls are only sent live, as `tool_started` and `tool_finished` events, and are not kept. */
export const threadMessageSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  createdAt: z.iso.datetime()
});
export type ThreadMessage = z.infer<typeof threadMessageSchema>;

/** The body of `POST /api/threads`. */
export const newThreadSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
