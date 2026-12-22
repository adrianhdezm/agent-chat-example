import { type ActorRefFrom, setup } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { machineTypes } from '../helpers/machine-types.helper.ts';
import { logger } from '../logger.ts';
import type { ThreadEvent } from '../models/live-thread.model.ts';
import type { ThreadMachine } from './thread.actor.ts';

type ThreadRef = ActorRefFrom<ThreadMachine>;

/**
 * What the registry hears. Facts say what `ThreadService` has already done to a row, and cannot be refused. Commands come from the
 * socket server, which has refused what it can before it sends one: a thread that is gone, one the client does not follow, an agent
 * the thread cannot change to.
 */
export type RegistryEvent =
  | { readonly type: 'thread_created'; readonly threadId: string }
  | { readonly type: 'thread_updated'; readonly threadId: string }
  | { readonly type: 'thread_deleted'; readonly threadId: string }
  | { readonly type: 'agent_replaced'; readonly threadIds: readonly string[] }
  | { readonly type: 'subscribe'; readonly threadId: string; readonly connectionId: string }
  | { readonly type: 'unsubscribe'; readonly threadId: string; readonly connectionId: string }
  | { readonly type: 'send'; readonly threadId: string; readonly content: string; readonly commandId: string }
  | { readonly type: 'stop'; readonly threadId: string }
  | { readonly type: 'status_changed'; readonly threadId: string }
  | { readonly type: 'close' };

/** What the registry is given when it is made. */
export interface RegistryDeps {
  readonly threadMachine: ThreadMachine;
  /** Tells one client, by the id of its connection. */
  readonly tell: (connectionId: string, event: ServerEvent) => void;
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

function registrySetup({ threadMachine }: Pick<RegistryDeps, 'threadMachine'>) {
  return setup({
    types: machineTypes<{
      context: { readonly threads: Readonly<Record<string, ThreadRef>> };
      events: RegistryEvent;
      emitted: { type: 'threads_changed' };
    }>(),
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

type RegistrySetup = ReturnType<typeof registrySetup>;

function registryActions(base: RegistrySetup, { tell }: RegistryDeps) {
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
    tellThreadFailed: base.createAction(({ context, event }) => {
      const threadId = threadIdOf(event);
      const thread = threadId === undefined ? undefined : context.threads[threadId];
      logger.error({ err: 'error' in event ? event.error : undefined, threadId }, 'live thread failed');
      for (const connectionId of thread?.getSnapshot().context.subscribers ?? []) {
        tell(connectionId, {
          type: 'agent_failed',
          threadId: threadId ?? '',
          message: 'The agent stopped unexpectedly. Your next message starts it again.'
        });
      }
    })
  };
}

/**
 * The live threads: an actor for each thread that someone has open or that is working, started by the first command for it and
 * forgotten once it ends itself. It decides nothing about a thread: it starts, forwards and stops, and says when the list of threads
 * has changed. At `close` it is `closing`: it takes no more commands, and is done once every thread has ended.
 */
export function createRegistryMachine(deps: RegistryDeps) {
  const base = registrySetup(deps);
  const machine = base.extend({ actions: registryActions(base, deps) });
  // Unhandled, one thread's error would stop the registry and every thread under it.
  const threadEndings = [
    { guard: 'hasThreadEnded', actions: 'forgetThread' },
    { guard: 'hasThreadFailed', actions: ['tellThreadFailed', 'forgetThread'] }
  ] as const;
  return machine.createMachine({
    context: { threads: {} },
    initial: 'running',
    states: {
      running: {
        on: {
          '*': threadEndings,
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
        on: { '*': threadEndings }
      },
      closed: { type: 'final' }
    }
  });
}

export type RegistryMachine = ReturnType<typeof createRegistryMachine>;
export type ThreadRegistry = ActorRefFrom<RegistryMachine>;

/** Whether the thread's agent is on a turn: only a live thread can be. */
export function isRunning(registry: ThreadRegistry, threadId: string): boolean {
  return registry.getSnapshot().context.threads[threadId]?.getSnapshot().matches('running') ?? false;
}

/** The agent on a turn of the thread, when the thread is with another one by now. */
export function leavingAgentOf(registry: ThreadRegistry, threadId: string) {
  const thread = registry.getSnapshot().context.threads[threadId]?.getSnapshot();
  return thread?.matches('running') ? thread.context.leavingAgent : undefined;
}
