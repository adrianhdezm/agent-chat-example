import { isDeepStrictEqual } from 'node:util';

import type { ServerEvent } from '@cortex/protocol';

import type { AgentProfile } from '../../harness/harness.interface.ts';
import type { ThreadService } from '../thread.service.ts';
import type { ThreadContext } from './thread.context.ts';

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
export function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !threads.savedSession(threadId) && threads.hasMessages(threadId);
}

/**
 * The thread as a client that comes is told it: the messages, turns and tool calls so far, whether its agent works, the reply so
 * far and the messages that wait.
 */
export function snapshotOf(threads: ThreadService, { threadId, partialReply, queue }: ThreadContext, isWorking: boolean): ServerEvent {
  const history = threads.history(threadId);
  return {
    type: 'subscribed',
    threadId,
    ...history,
    isWorking,
    partialReply: partialReply.trim() === '' ? null : partialReply,
    queuedMessages: [...queue]
  };
}

/** Tells every client that follows the thread, with the `notify` its machine was given. */
export function notifySubscribers(
  notify: (connectionId: string, event: ServerEvent) => void,
  { subscribers }: ThreadContext,
  event: ServerEvent
): void {
  for (const connectionId of subscribers) {
    notify(connectionId, event);
  }
}

/**
 * Whether a session started with one profile runs as another asks: on the same model, with the same effort, the same skills and the same
 * MCP servers.
 */
export function runsAs(session: AgentProfile | undefined, profile: AgentProfile): boolean {
  return (
    session?.model === profile.model &&
    session.effort === profile.effort &&
    isDeepStrictEqual(session.skills, profile.skills) &&
    isDeepStrictEqual(session.mcpServers, profile.mcpServers)
  );
}
