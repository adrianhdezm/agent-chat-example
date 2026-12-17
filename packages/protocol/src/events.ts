import { z } from 'zod';

import { threadMessageSchema } from './thread.ts';
import { threadToolCallSchema, toolInputSchema } from './tools.ts';
import { threadTurnSchema, turnSchema } from './turn.ts';

/**
 * What the server sends over the WebSocket, each named for what happened. `subscribed` answers a `subscribe` and replaces what the
 * client shows; the events that follow add to it.
 *
 * A turn runs from `turn_started` to `turn_ended`. In between, the reply comes as `message_delta` pieces until the `message_added`
 * that holds it whole, and each tool the agent uses is a `tool_started`, then a `tool_finished` with the same `toolUseId`, unless the
 * turn was stopped first. A tool is named as every harness names it, where they share one: see `CommonToolName`. Files a harness
 * changed with no tool of its own come the same way, as a `fileChange`. A message sent while the agent works is `message_queued`; when the turns before it have ended, it is a
 * `message_added` just before its own `turn_started`. The agent can also start a turn with no message, as when a command it left
 * running ends.
 *
 * Those are of the thread the client follows. `threads_changed` goes to every client, when a thread is created or deleted or its status
 * changes: the list of threads is to be read again. `agents_changed` does the same for the agents, when one is created, changed or
 * deleted, and `environments_changed` for the environments.
 *
 * A `command_rejected` has no `threadId` when the command it refuses could not be read.
 */
export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected') }),
  z.object({
    type: z.literal('subscribed'),
    threadId: z.uuid(),
    messages: z.array(threadMessageSchema),
    /** The turns that have ended, in order. */
    turns: z.array(threadTurnSchema),
    /** The tool calls so far, in the order they started. */
    toolCalls: z.array(threadToolCallSchema),
    isWorking: z.boolean(),
    /** Whether the agent waits for its working copy, which the first message has made. */
    isPreparing: z.boolean(),
    /** The threads whose agents have to end their turn first, as they work in the same files. */
    waitingFor: z.array(z.uuid()),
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
    /** The tool's common name, one of `CommonToolName`, or the harness's own for a tool that has none. */
    toolName: z.string(),
    /** The harness's own name for the tool. */
    nativeToolName: z.string(),
    /** As the harness gives it, in its own shape. */
    toolInput: toolInputSchema
  }),
  z.object({ type: z.literal('tool_finished'), threadId: z.uuid(), toolUseId: z.string(), isError: z.boolean() }),
  z.object({ type: z.literal('turn_started'), threadId: z.uuid() }),
  /** The repositories are being copied and set up for the thread, between its `turn_started` and the agent's first word. */
  z.object({ type: z.literal('preparing_started'), threadId: z.uuid() }),
  z.object({ type: z.literal('preparing_ended'), threadId: z.uuid() }),
  /** Its turn has started, and its agent waits for those of other threads, which work in the same files; for none once it can go on. */
  z.object({ type: z.literal('waiting_changed'), threadId: z.uuid(), waitingFor: z.array(z.uuid()) }),
  z.object({
    type: z.literal('turn_ended'),
    threadId: z.uuid(),
    ...turnSchema.shape
  }),
  z.object({ type: z.literal('threads_changed') }),
  z.object({ type: z.literal('agents_changed') }),
  z.object({ type: z.literal('environments_changed') }),
  z.object({ type: z.literal('thread_deleted'), threadId: z.uuid() }),
  z.object({ type: z.literal('command_rejected'), threadId: z.uuid().nullable(), reason: z.string() }),
  z.object({ type: z.literal('agent_failed'), threadId: z.uuid(), message: z.string() }),
  /** The agent could not pick up the thread where it left off, and goes on without what was said before. */
  z.object({ type: z.literal('agent_reset'), threadId: z.uuid(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
