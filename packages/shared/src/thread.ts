import { z } from 'zod';

export const threadSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Thread = z.infer<typeof threadSchema>;

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** A command the agent put in the background is `running` until it ends, which can be long after the agent's reply. */
export const toolStatusSchema = z.enum(['running', 'done', 'failed', 'stopped']);
export type ToolStatus = z.infer<typeof toolStatusSchema>;

const messageBase = z.object({ id: z.uuid(), threadId: z.uuid(), timestamp: z.iso.datetime() });

/** One entry of a conversation. A tool call is an entry too, so reopening a thread shows what the agent did. */
export const threadMessageSchema = z.discriminatedUnion('role', [
  messageBase.extend({ role: z.literal('user'), content: z.string() }),
  messageBase.extend({ role: z.literal('assistant'), content: z.string() }),
  messageBase.extend({
    role: z.literal('tool_use'),
    toolName: z.string(),
    toolInput: toolInputSchema,
    status: toolStatusSchema,
    /** What the tool answered, shortened when long; null while it runs or when it has nothing to show. */
    output: z.string().nullable()
  })
]);
export type ThreadMessage = z.infer<typeof threadMessageSchema>;
export type ToolUseMessage = Extract<ThreadMessage, { role: 'tool_use' }>;

/** The body of `POST /api/threads`. */
export const createThreadSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
