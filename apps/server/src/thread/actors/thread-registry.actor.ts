import { type ActorRefFrom, assign, enqueueActions, setup } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { AGENT_STOPPED_MESSAGE } from '../../harness/harness.constants.ts';
import { machineTypes } from '../../platform/lib/machine-types.ts';
import { logger } from '../../platform/logger.ts';
import type { RegistryContext, RegistryEmitted, RegistryEvent } from './thread-registry.context.ts';
import { forThread, threadIdOf } from './thread-registry.utils.ts';
import type { ThreadMachine } from './thread.actor.ts';

/** What the registry is given when it is made. */
export interface RegistryMachineOptions {
  readonly threadMachine: ThreadMachine;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/**
 * The live threads: an actor for each thread that someone has open or that is working, started by the first command for it and
 * forgotten once it ends itself. It decides nothing about a thread: it starts, forwards and stops, and says when the list of threads
 * has changed. At `close` it is `closing`: it takes no more commands, and is done once every thread has ended.
 */
export function createRegistryMachine({ threadMachine, notify }: RegistryMachineOptions) {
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
    },
    actions: {
      startThread: assign({
        threads: ({ context, event, spawn }) => {
          const threadId = threadIdOf(event);
          return threadId === undefined
            ? context.threads
            : { ...context.threads, [threadId]: spawn('thread', { id: threadId, input: { threadId } }) };
        }
      }),
      // Through the reference, never by id: sending to an id with no child would stop the registry.
      forward: enqueueActions(({ context, event, enqueue }) => {
        const threadId = threadIdOf(event);
        const thread = threadId === undefined ? undefined : context.threads[threadId];
        const threadEvent = forThread(event);
        if (thread && threadEvent) {
          enqueue.sendTo(thread, threadEvent);
        }
      }),
      replaceAgents: enqueueActions(({ context, event, enqueue }) => {
        const threadIds = event.type === 'agent_replaced' ? event.threadIds : [];
        for (const threadId of threadIds) {
          const thread = context.threads[threadId];
          if (thread) {
            enqueue.sendTo(thread, { type: 'agent_replaced' });
          }
        }
      }),
      closeAll: enqueueActions(({ context, enqueue }) => {
        const threads = Object.values(context.threads);
        for (const thread of threads) {
          enqueue.sendTo(thread, { type: 'close' });
        }
      }),
      emitThreadsChanged: enqueueActions(({ enqueue }) => {
        enqueue.emit({ type: 'threads_changed' });
      }),
      // Forgetting a child is these two together: a child that has ended is not removed for you.
      forgetThread: enqueueActions(({ context, event, enqueue }) => {
        const threadId = threadIdOf(event);
        if (threadId === undefined) {
          return;
        }
        enqueue.stopChild(threadId);
        enqueue.assign({ threads: Object.fromEntries(Object.entries(context.threads).filter(([id]) => id !== threadId)) });
      }),
      /** A thread failed on something it did, such as a save: who follows it is told, and the next command starts it afresh. */
      notifyThreadFailed: ({ context, event }) => {
        const threadId = threadIdOf(event);
        const thread = threadId === undefined ? undefined : context.threads[threadId];
        logger.error({ err: 'error' in event ? event.error : undefined, threadId }, 'live thread failed');
        for (const connectionId of thread?.getSnapshot().context.subscribers ?? []) {
          notify(connectionId, { type: 'agent_failed', threadId: threadId ?? '', message: AGENT_STOPPED_MESSAGE });
        }
      }
    }
  }).createMachine({
    id: 'registry',
    context: { threads: {} },
    initial: 'running',
    states: {
      running: {
        on: {
          // Unhandled, one thread's error would stop the registry and every thread under it.
          '*': [
            { guard: 'hasThreadEnded', actions: 'forgetThread' },
            { guard: 'hasThreadFailed', actions: ['notifyThreadFailed', 'forgetThread'] }
          ],
          thread_created: { actions: 'emitThreadsChanged' },
          thread_updated: { actions: 'emitThreadsChanged' },
          status_changed: { actions: 'emitThreadsChanged' },
          thread_deleted: { actions: ['forward', 'emitThreadsChanged'] },
          agent_replaced: { actions: ['replaceAgents', 'emitThreadsChanged'] },
          subscribe: [{ guard: 'isLive', actions: 'forward' }, { actions: ['startThread', 'forward'] }],
          send: [{ guard: 'isLive', actions: 'forward' }, { actions: ['startThread', 'forward'] }],
          unsubscribe: { guard: 'isLive', actions: 'forward' },
          stop: { guard: 'isLive', actions: 'forward' },
          close: 'closing'
        }
      },
      // The server stops: what was said is kept, and a turn under way stays marked so, for a restart to tell.
      closing: {
        entry: 'closeAll',
        always: { guard: 'hasNoThreads', target: 'closed' },
        on: {
          '*': [
            { guard: 'hasThreadEnded', actions: 'forgetThread' },
            { guard: 'hasThreadFailed', actions: ['notifyThreadFailed', 'forgetThread'] }
          ]
        }
      },
      closed: { type: 'final' }
    }
  });
}

export type RegistryMachine = ReturnType<typeof createRegistryMachine>;
export type ThreadRegistry = ActorRefFrom<RegistryMachine>;
