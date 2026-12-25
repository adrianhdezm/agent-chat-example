import { z } from 'zod';

import { queuedMessageSchema, sentMessageSchema, threadMessageSchema } from './thread.ts';
import { threadToolCallSchema, toolInputSchema } from './tools.ts';
import { seqSchema, threadTurnSchema } from './turn.ts';

/**
 * What the server sends over the WebSocket, each named for what happened. `subscribed` answers a `subscribe` and replaces what the
 * client shows; the events that follow add to it. It comes again when the thread is rewound, to everyone who follows it: what is
 * kept of the thread is then less than they show.
 *
 * What is kept of a thread, its messages, the ends of its turns and its tool calls, carries a `seq` that orders it among the rest:
 * `subscribed` gives each list in that order, and what follows comes in it.
 *
 * A turn runs from `turn_started` to `turn_ended`. In between, the reply comes as `message_delta` pieces until the `message_added`
 * that holds it whole, and each tool the agent uses is a `tool_started`, then a `tool_finished` with the same `toolUseId`, unless the
 * turn was stopped first. A tool is named as every harness names it, where they share one: see `CommonToolName`. Files a harness
 * changed with no tool of its own come the same way, as a `fileChange`. A message sent while the agent works is `message_queued`; when the turns before it have ended, it is a
 * `message_added` just before its own `turn_started`. One that was asked to go now is a `message_added` within the turn under way,
 * as it is given to the agent, with no `turn_started` of its own. `queue_changed` has the messages that wait, as they are by then,
 * when one was taken out or put before the others. The agent can also start a turn with no message, as when a command it left
 * running ends.
 *
 * In a turn, `agent_trouble` says what holds the agent up, as a connection it has lost: it goes on once it can, and the turn has not
 * ended. What comes next from the agent says that it is over.
 *
 * Those are of the thread the client follows. `threads_changed` goes to every client, when a thread is created or deleted or its status
 * changes: the list of threads is to be read again. `agents_changed` does the same for the agents, when one is created, changed or
 * deleted, `harnesses_changed` for the harnesses, when the login of one starts to work or no longer does, or another default is picked, `skills_changed` for the skills, `projects_changed` for the projects, `mcp_servers_changed` for the MCP servers and
 * `access_tokens_changed` for the tokens.
 *
 * A `command_rejected` has the `commandId` of the command it refuses, and neither that nor a `threadId` when the command could not be
 * read.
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
    /** What the agent has written so far of a reply it is still writing. */
    partialReply: z.string().nullable(),
    /** Messages that wait for the agent's turn to end, in order. */
    queuedMessages: z.array(queuedMessageSchema)
  }),
  z.object({ type: z.literal('message_queued'), threadId: z.uuid(), ...sentMessageSchema.shape }),
  /** The messages that wait, in order, once one of them left the queue unsaid or was put before the others. */
  z.object({ type: z.literal('queue_changed'), threadId: z.uuid(), queuedMessages: z.array(queuedMessageSchema) }),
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
    toolInput: toolInputSchema,
    seq: seqSchema
  }),
  z.object({ type: z.literal('tool_finished'), threadId: z.uuid(), toolUseId: z.string(), isError: z.boolean() }),
  z.object({ type: z.literal('turn_started'), threadId: z.uuid() }),
  z.object({
    type: z.literal('turn_ended'),
    threadId: z.uuid(),
    ...threadTurnSchema.shape
  }),
  z.object({ type: z.literal('threads_changed') }),
  z.object({ type: z.literal('agents_changed') }),
  z.object({ type: z.literal('harnesses_changed') }),
  z.object({ type: z.literal('skills_changed') }),
  z.object({ type: z.literal('projects_changed') }),
  z.object({ type: z.literal('mcp_servers_changed') }),
  z.object({ type: z.literal('access_tokens_changed') }),
  z.object({ type: z.literal('thread_deleted'), threadId: z.uuid() }),
  z.object({ type: z.literal('command_rejected'), threadId: z.uuid().nullable(), commandId: z.uuid().nullable(), reason: z.string() }),
  z.object({ type: z.literal('agent_failed'), threadId: z.uuid(), message: z.string() }),
  z.object({ type: z.literal('agent_trouble'), threadId: z.uuid(), message: z.string() }),
  /** The agent could not pick up the thread where it left off, and goes on without what was said before. */
  z.object({ type: z.literal('agent_reset'), threadId: z.uuid(), message: z.string() }),
  /** An MCP server of the agent could not be asked, and why. The agent goes on without what it wanted of it. */
  z.object({ type: z.literal('mcp_server_failed'), threadId: z.uuid(), message: z.string() })
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
