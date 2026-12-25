import { type ActorRefFrom, type DoneActorEvent, type ErrorActorEvent, assign, emit, enqueueActions, setup } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { AGENT_STOPPED_MESSAGE } from '../../harness/harness.constants.ts';
import { machineTypes } from '../../platform/lib/machine-types.ts';
import { logger } from '../../platform/logger.ts';
import type { ForThread, RegistryContext, RegistryEmitted, RegistryEvent } from './thread-registry.context.ts';
import { forThread } from './thread-registry.utils.ts';
import type { ThreadMachine } from './thread.actor.ts';

/** What an action is given of the event it is for. */
interface Named {
  readonly threadId: string;
}
interface Replaced {
  readonly threadIds: readonly string[];
}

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
      isLive: ({ context }, { threadId }: Named) => threadId in context.threads,
      hasNoThreads: ({ context }) => Object.keys(context.threads).length === 0
    },
    actions: {
      // The thread is given the registry, to tell when its status changed.
      startThread: assign({
        threads: ({ context, spawn, self }, { threadId }: Named) => ({
          ...context.threads,
          [threadId]: spawn('thread', { id: threadId, input: { threadId, parent: self } })
        })
      }),
      // Through the reference, never by id: sending to an id with no child would stop the registry.
      forward: enqueueActions(({ context, enqueue }, event: ForThread) => {
        const thread = context.threads[event.threadId];
        if (thread) {
          enqueue.sendTo(thread, forThread(event));
        }
      }),
      replaceAgents: enqueueActions(({ context, enqueue }, { threadIds }: Replaced) => {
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
      emitThreadsChanged: emit({ type: 'threads_changed' }),
      // Forgetting a child is these two together: a child that has ended is not removed for you. Its actor has its thread's id.
      forgetThread: enqueueActions(({ context, enqueue }, { actorId }: DoneActorEvent | ErrorActorEvent) => {
        enqueue.stopChild(actorId);
        enqueue.assign({ threads: Object.fromEntries(Object.entries(context.threads).filter(([id]) => id !== actorId)) });
      }),
      /** A thread failed on something it did, such as a save: who follows it is told, and the next command starts it afresh. */
      notifyThreadFailed: ({ context }, { actorId, error }: ErrorActorEvent) => {
        logger.error({ err: error, threadId: actorId }, 'live thread failed');
        for (const connectionId of context.threads[actorId]?.getSnapshot().context.subscribers ?? []) {
          notify(connectionId, { type: 'agent_failed', threadId: actorId, message: AGENT_STOPPED_MESSAGE });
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
          // XState's own events for a child that ended, or failed, whichever its id.
          'xstate.done.actor.*': { actions: { type: 'forgetThread', params: ({ event }) => event } },
          // Unhandled, one thread's error would stop the registry and every thread under it.
          'xstate.error.actor.*': {
            actions: [
              { type: 'notifyThreadFailed', params: ({ event }) => event },
              { type: 'forgetThread', params: ({ event }) => event }
            ]
          },
          thread_created: { actions: 'emitThreadsChanged' },
          thread_updated: { actions: 'emitThreadsChanged' },
          status_changed: { actions: 'emitThreadsChanged' },
          thread_deleted: { actions: [{ type: 'forward', params: ({ event }) => event }, 'emitThreadsChanged'] },
          // Its tokens are fewer, and its title may be gone.
          thread_rewound: { actions: [{ type: 'forward', params: ({ event }) => event }, 'emitThreadsChanged'] },
          agent_replaced: { actions: [{ type: 'replaceAgents', params: ({ event }) => event }, 'emitThreadsChanged'] },
          subscribe: [
            { guard: { type: 'isLive', params: ({ event }) => event }, actions: { type: 'forward', params: ({ event }) => event } },
            {
              actions: [
                { type: 'startThread', params: ({ event }) => event },
                { type: 'forward', params: ({ event }) => event }
              ]
            }
          ],
          send: [
            { guard: { type: 'isLive', params: ({ event }) => event }, actions: { type: 'forward', params: ({ event }) => event } },
            {
              actions: [
                { type: 'startThread', params: ({ event }) => event },
                { type: 'forward', params: ({ event }) => event }
              ]
            }
          ],
          // A client only says so of the thread it follows, which is live for as long as it does.
          look: { guard: { type: 'isLive', params: ({ event }) => event }, actions: { type: 'forward', params: ({ event }) => event } },
          unsubscribe: {
            guard: { type: 'isLive', params: ({ event }) => event },
            actions: { type: 'forward', params: ({ event }) => event }
          },
          stop: { guard: { type: 'isLive', params: ({ event }) => event }, actions: { type: 'forward', params: ({ event }) => event } },
          // Only a live thread has an agent to say it to.
          mcp_server_failed: {
            guard: { type: 'isLive', params: ({ event }) => event },
            actions: { type: 'forward', params: ({ event }) => event }
          },
          // Only a live thread has messages that wait.
          send_now: {
            guard: { type: 'isLive', params: ({ event }) => event },
            actions: { type: 'forward', params: ({ event }) => event }
          },
          unqueue: { guard: { type: 'isLive', params: ({ event }) => event }, actions: { type: 'forward', params: ({ event }) => event } },
          close: { target: 'closing' }
        }
      },
      // The server stops: what was said is kept, and a turn under way stays marked so, for a restart to tell.
      closing: {
        entry: 'closeAll',
        always: { guard: 'hasNoThreads', target: 'closed' },
        on: {
          'xstate.done.actor.*': { actions: { type: 'forgetThread', params: ({ event }) => event } },
          'xstate.error.actor.*': {
            actions: [
              { type: 'notifyThreadFailed', params: ({ event }) => event },
              { type: 'forgetThread', params: ({ event }) => event }
            ]
          }
        }
      },
      closed: { type: 'final' }
    }
  });
}

export type RegistryMachine = ReturnType<typeof createRegistryMachine>;
export type ThreadRegistry = ActorRefFrom<RegistryMachine>;
