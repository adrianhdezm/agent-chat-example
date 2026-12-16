import { z } from 'zod';

import { threadMessageSchema } from './thread.ts';

export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/** How a turn of the agent ended: `stopped` when someone asked it to. */
export const turnOutcomeSchema = z.enum(['completed', 'stopped', 'failed']);
export type TurnOutcome = z.infer<typeof turnOutcomeSchema>;

/**
 * What the server sends over the WebSocket, each named for what happened. `subscribed` answers a `subscribe` and replaces what the
 * client shows; the events that follow add to it.
 *
 * A turn runs from `turn_started` to `turn_ended`. In between, the reply comes as `message_delta` pieces until the `message_added`
 * that holds it whole, and each tool the agent uses is a `tool_started`, then a `tool_finished` with the same `toolUseId`, unless the
 * turn was stopped first. A message sent while the agent works is `message_queued`; when the turns before it have ended, it is a
 * `message_added` just before its own `turn_started`. The agent can also start a turn with no message, as when a command it left
 * running ends.
 *
 * A `command_rejected` has no `threadId` when the command it refuses could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({
    type: z.literal('subscribed'),
    threadId: z.uuid(),
    messages: z.array(threadMessageSchema),
    isWorking: z.boolean(),
    /** What the agent has written so far of a reply it is still writing. */
    partialReply: z.string().nullable(),
    /** Messages that wait for the agent's turn to end, in order. */
    queuedMessages: z.array(z.string())
  }),
  z.object({ type: z.literal('message_queued'), threadId: z.uuid(), content: z.string() }),
  z.object({ type: z.literal('message_added'), threadId: z.uuid(), message: threadMessageSchema }),
  z.object({ type: z.literal('message_delta'), threadId: z.uuid(), text: z.string() }),
  z.object({
    type: z.literal('tool_started'),
    threadId: z.uuid(),
    toolUseId: z.string(),
    toolName: z.string(),
    toolInput: toolInputSchema
  }),
  z.object({ type: z.literal('tool_finished'), threadId: z.uuid(), toolUseId: z.string(), isError: z.boolean() }),
  z.object({ type: z.literal('turn_started'), threadId: z.uuid() }),
  z.object({
    type: z.literal('turn_ended'),
    threadId: z.uuid(),
    outcome: turnOutcomeSchema,
    durationMs: z.number().nonnegative(),
    /** What the model read in the turn, cached or not: every step of a turn reads the thread so far again. */
    inputTokens: z.int().nonnegative(),
    /** The part of `inputTokens` that was read from the cache. */
    cachedInputTokens: z.int().nonnegative(),
    /** What the model wrote in the turn, tool calls and thinking included. */
    outputTokens: z.int().nonnegative()
  }),
  z.object({ type: z.literal('thread_deleted'), threadId: z.uuid() }),
  z.object({ type: z.literal('command_rejected'), threadId: z.uuid().nullable(), reason: z.string() }),
  z.object({ type: z.literal('agent_failed'), threadId: z.uuid(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
