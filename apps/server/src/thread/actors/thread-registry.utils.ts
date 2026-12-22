import { setup } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { AGENT_STOPPED_MESSAGE } from '../../harness/harness.constants.ts';
import { machineTypes } from '../../platform/lib/machine-types.ts';
import { logger } from '../../platform/logger.ts';
import type { RegistryContext, RegistryEmitted, RegistryEvent } from './thread-registry.context.ts';
import type { ThreadMachine } from './thread.actor.ts';
import type { ThreadEvent } from './thread.context.ts';

/** What the registry is given when it is made. */
export interface RegistryDeps {
  readonly threadMachine: ThreadMachine;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/** What a command or fact asks of the thread it names, as that thread takes it. */
function forThread(event: RegistryEvent): ThreadEvent | undefined {
  switch (event.type) {
    case 'subscribe':
    case 'unsubscribe':
      return { type: event.type, connectionId: event.connectionId };
    case 'send':
      return { type: 'send', content: event.content, commandId: event.commandId };
    case 'stop':
    case 'thread_deleted':
      return { type: event.type };
    default:
      return undefined;
  }
}

/** The thread an event names: its own, or the actor's that ended, which XState names by its id. */
function threadIdOf(event: object): string | undefined {
  if ('threadId' in event && typeof event.threadId === 'string') {
    return event.threadId;
  }
  return 'actorId' in event && typeof event.actorId === 'string' ? event.actorId : undefined;
}

/** What the registry starts and checks, before its actions. */
export function registrySetup({ threadMachine }: Pick<RegistryDeps, 'threadMachine'>) {
  return setup({
    types: machineTypes<{ context: RegistryContext; events: RegistryEvent; emitted: RegistryEmitted }>(),
    actors: { thread: threadMachine },
    guards: {
      isLive: ({ context, event }) => {
        const threadId = threadIdOf(event);
        return threadId !== undefined && threadId in context.threads;
      },
      hasNoThreads: ({ context }) => Object.keys(context.threads).length === 0,
      // XState's own events for a child that ended, or failed, named by the child's id.
      hasThreadEnded: ({ event }) => event.type.startsWith('xstate.done.actor.'),
      hasThreadFailed: ({ event }) => event.type.startsWith('xstate.error.actor.')
    }
  });
}

export type RegistrySetup = ReturnType<typeof registrySetup>;

/** What the registry does with its threads: it starts, forwards, closes and forgets, and says when the list has changed. */
export function registryActions(base: RegistrySetup, { notify }: RegistryDeps) {
  return {
    startThread: base.assign({
      threads: ({ context, event, spawn }) => {
        const threadId = threadIdOf(event);
        return threadId === undefined
          ? context.threads
          : { ...context.threads, [threadId]: spawn('thread', { id: threadId, input: { threadId } }) };
      }
    }),
    // Through the reference, never by id: sending to an id with no child would stop the registry.
    forward: base.enqueueActions(({ context, event, enqueue }) => {
      const threadId = threadIdOf(event);
      const thread = threadId === undefined ? undefined : context.threads[threadId];
      const threadEvent = forThread(event);
      if (thread && threadEvent) {
        enqueue.sendTo(thread, threadEvent);
      }
    }),
    replaceAgents: base.enqueueActions(({ context, event, enqueue }) => {
      const threadIds = event.type === 'agent_replaced' ? event.threadIds : [];
      for (const threadId of threadIds) {
        const thread = context.threads[threadId];
        if (thread) {
          enqueue.sendTo(thread, { type: 'agent_replaced' });
        }
      }
    }),
    closeAll: base.enqueueActions(({ context, enqueue }) => {
      const threads = Object.values(context.threads);
      for (const thread of threads) {
        enqueue.sendTo(thread, { type: 'close' });
      }
    }),
    emitThreadsChanged: base.enqueueActions(({ enqueue }) => {
      enqueue.emit({ type: 'threads_changed' });
    }),
    // Forgetting a child is these two together: a child that has ended is not removed for you.
    forgetThread: base.enqueueActions(({ context, event, enqueue }) => {
      const threadId = threadIdOf(event);
      if (threadId === undefined) {
        return;
      }
      enqueue.stopChild(threadId);
      enqueue.assign({ threads: Object.fromEntries(Object.entries(context.threads).filter(([id]) => id !== threadId)) });
    }),
    /** A thread failed on something it did, such as a save: who follows it is told, and the next command starts it afresh. */
    notifyThreadFailed: base.createAction(({ context, event }) => {
      const threadId = threadIdOf(event);
      const thread = threadId === undefined ? undefined : context.threads[threadId];
      logger.error({ err: 'error' in event ? event.error : undefined, threadId }, 'live thread failed');
      for (const connectionId of thread?.getSnapshot().context.subscribers ?? []) {
        notify(connectionId, { type: 'agent_failed', threadId: threadId ?? '', message: AGENT_STOPPED_MESSAGE });
      }
    })
  };
}
