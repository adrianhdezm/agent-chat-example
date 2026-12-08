import { z } from 'zod';

export const conversationSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Conversation = z.infer<typeof conversationSchema>;

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** A command the agent put in the background is `running` until it ends, which can be long after the agent's reply. */
export const toolStatusSchema = z.enum(['running', 'done', 'failed', 'stopped']);
export type ToolStatus = z.infer<typeof toolStatusSchema>;

const messageBase = z.object({ id: z.uuid(), conversationId: z.uuid(), timestamp: z.iso.datetime() });

/** One entry of a conversation. A tool call is an entry too, so reopening a conversation shows what the agent did. */
export const conversationMessageSchema = z.discriminatedUnion('role', [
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
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;
export type ToolUseMessage = Extract<ConversationMessage, { role: 'tool_use' }>;

/** The body of `POST /api/conversations`. */
export const createConversationSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
