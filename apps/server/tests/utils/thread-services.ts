import { createActor } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { createHarnessMachine, sessionFor } from '../../src/actors/harness.actor.ts';
import { type ThreadRegistry, createRegistryMachine } from '../../src/actors/thread-registry.actor.ts';
import { createThreadMachine } from '../../src/actors/thread.actor.ts';
import { Connections } from '../../src/helpers/connections.helper.ts';
import { PendingWork } from '../../src/helpers/pending-work.helper.ts';
import type { SendOptions } from '../../src/helpers/thread-choice.helper.ts';
import type { HarnessChoice } from '../../src/models/harness.model.ts';
import type { ThreadDaos } from '../../src/models/thread-runtime.model.ts';
import type { Workspace } from '../../src/models/workspace.model.ts';
import { LiveThreadService } from '../../src/services/live-thread.service.ts';
import { ThreadService } from '../../src/services/thread.service.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** A live thread as a client drives it: what the socket commands do with it, without a socket. */
export class TestThread {
  readonly #threadId: string;
  readonly #registry: ThreadRegistry;
  readonly #threads: ThreadService;
  readonly #connections: Connections;
  readonly #connectionIds = new Map<Subscriber, string>();

  constructor(
    threadId: string,
    { registry, threads, connections }: { registry: ThreadRegistry; threads: ThreadService; connections: Connections }
  ) {
    this.#threadId = threadId;
    this.#registry = registry;
    this.#threads = threads;
    this.#connections = connections;
  }

  get status(): string {
    return this.#threads.get(this.#threadId).status;
  }

  /** Calls the listener each time the list of threads may have changed, its status among it. */
  onStatusChange(listener: () => void): void {
    this.#registry.on('threads_changed', listener);
  }

  subscribe(subscriber: Subscriber): void {
    const connectionId = crypto.randomUUID();
    this.#connectionIds.set(subscriber, connectionId);
    this.#connections.add(connectionId, subscriber);
    this.#registry.send({ type: 'subscribe', threadId: this.#threadId, connectionId });
  }

  unsubscribe(subscriber: Subscriber): void {
    const connectionId = this.#connectionIds.get(subscriber);
    if (connectionId !== undefined) {
      this.#registry.send({ type: 'unsubscribe', threadId: this.#threadId, connectionId });
      this.#connections.remove(connectionId);
    }
  }

  /** As `sendToThread`: the agent it chooses is taken first, or it throws and nothing is sent. */
  send(content: string, { commandId = crypto.randomUUID(), ...choice }: SendOptions = {}): void {
    this.#threads.choose(this.#threadId, choice);
    this.#registry.send({ type: 'send', threadId: this.#threadId, content, commandId });
  }

  stop(): Promise<void> {
    this.#registry.send({ type: 'stop', threadId: this.#threadId });
    return Promise.resolve();
  }

  /** As `ThreadService.moveToBuiltIn` tells the registry, for this thread alone. */
  startAnew(): void {
    this.#registry.send({ type: 'agent_replaced', threadIds: [this.#threadId] });
  }

  /** As `ThreadService.delete` tells the registry, leaving the row. */
  closeAsDeleted(): void {
    this.#registry.send({ type: 'thread_deleted', threadId: this.#threadId });
  }
}

/** The services and machines of the threads, built as `server.ts` builds them. */
export function startThreadServices(daos: ThreadDaos, choice: HarnessChoice, workspace: Workspace) {
  const live = new LiveThreadService(daos);
  const connections = new Connections();
  const tell = (connectionId: string, event: ServerEvent): void => {
    connections.tell(connectionId, event);
  };
  const closingSessions = new PendingWork();
  const harnessMachine = createHarnessMachine({ session: sessionFor(choice.harnesses, closingSessions) });
  const threadMachine = createThreadMachine({ live, harnesses: choice.harnesses, workspace, tell, harnessMachine });
  const registry = createActor(createRegistryMachine({ threadMachine, tell })).start();
  const threads = new ThreadService(daos, registry, choice, workspace);
  // One front for each thread, as a client keeps one connection: it knows the connections it subscribed.
  const fronts = new Map<string, TestThread>();
  return {
    live,
    registry,
    threads,
    connections,
    closingSessions,
    open: (threadId: string): TestThread => {
      const front = fronts.get(threadId) ?? new TestThread(threadId, { registry, threads, connections });
      fronts.set(threadId, front);
      return front;
    },
    /** How many threads have an actor now. */
    liveCount: () => Object.keys(registry.getSnapshot().context.threads).length
  };
}
