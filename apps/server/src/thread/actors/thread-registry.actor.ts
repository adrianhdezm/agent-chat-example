import type { ActorRefFrom } from 'xstate';

import { type RegistryDeps, registryActions, registrySetup } from './thread-registry.utils.ts';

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
    { guard: 'hasThreadFailed', actions: ['notifyThreadFailed', 'forgetThread'] }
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
