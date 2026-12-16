import { z } from 'zod';

import { threadMessageSchema } from './thread.ts';

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** How a turn of the agent ended: `stopped` when someone asked it to. */
export const turnOutcomeSchema = z.enum(['completed', 'stopped', 'failed']);
export type TurnOutcome = z.infer<typeof turnOutcomeSchema>;

/**
 * What the server sends over the WebSocket. `history` answers a `subscribe`, says whether the agent is in the middle of a turn,
 * and replaces what the client shows; the messages and tool calls that follow add to it, until `turn_ended`. An `error` has no
 * `threadId` when the command it refuses could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({ type: z.literal('history'), threadId: z.uuid(), messages: z.array(threadMessageSchema), isWorking: z.boolean() }),
  z.object({ type: z.literal('user_message'), threadId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('assistant_message'), threadId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('tool_use'), threadId: z.uuid(), toolName: z.string(), toolInput: toolInputSchema }),
  z.object({ type: z.literal('turn_ended'), threadId: z.uuid(), outcome: turnOutcomeSchema }),
  z.object({ type: z.literal('error'), threadId: z.uuid().nullable(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
