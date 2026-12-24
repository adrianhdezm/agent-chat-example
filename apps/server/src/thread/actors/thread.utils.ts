import { isDeepStrictEqual } from 'node:util';
import { fromPromise } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import type { AgentProfile } from '../../harness/harness.interface.ts';
import { AppError } from '../../platform/errors/app.error.ts';
import { logger } from '../../platform/logger.ts';
import { CHECKOUT_FAILED_MESSAGE } from '../thread.constants.ts';
import type { ThreadService } from '../thread.service.ts';
import type { MissingRepository, WorktreeService } from '../worktree.service.ts';
import type { ThreadContext } from './thread.context.ts';

/** Gives a thread the repositories it is still to get. Stopping it stops that. */
export function checkoutFor(threads: ThreadService, worktrees: WorktreeService) {
  return fromPromise(({ input, signal }: { readonly input: Pick<ThreadContext, 'threadId'>; readonly signal: AbortSignal }) =>
    worktrees.addMissing(threads.requireThread(input.threadId), signal)
  );
}

/** Why a thread did not get its repositories, for its clients. */
export function checkoutFailure(error: unknown): string {
  if (error instanceof AppError) {
    return error.clientMessage;
  }
  logger.error({ err: error }, 'repositories not checked out');
  return CHECKOUT_FAILED_MESSAGE;
}

/** The repositories a thread is still to get before its agent starts. */
export function missingRepositories(threads: ThreadService, worktrees: WorktreeService, threadId: string): MissingRepository[] {
  const thread = threads.find(threadId);
  return thread ? worktrees.missingFor(thread) : [];
}

/** What the thread waits for while it gets those, for its clients. */
export function describeCheckout(missing: readonly MissingRepository[]): string {
  const list = new Intl.ListFormat('en');
  const latest = `Getting the latest ${list.format(missing.map(({ name }) => name))}`;
  const setups = missing.flatMap(({ name, setupCommand }) => (setupCommand === null ? [] : [`"${setupCommand}" in ${name}`]));
  return setups.length === 0 ? `${latest}…` : `${latest}, then running ${list.format(setups)}. This can take a few minutes…`;
}

/**
 * Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. The first
 * agent of a thread is told all that was said before it.
 */
export function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return (
    harness === undefined && threads.find(threadId)?.hasBegun === true && !threads.savedSession(threadId) && threads.hasMessages(threadId)
  );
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
