import type { ServerEvent } from '@cortex/protocol';

import { createAgentService } from '../../src/agent/index.ts';
import type { HarnessChoice } from '../../src/harness/index.ts';
import { Connections } from '../../src/platform/socket/connections.ts';
import { startThreads } from '../../src/thread/index.ts';
import type { SendOptions } from '../../src/thread/thread-choice.ts';
import type { ThreadRegistry } from '../../src/thread/thread-registry.actor.ts';
import type { ThreadService } from '../../src/thread/thread.service.ts';
import type { Workspace } from '../../src/thread/workspace.service.ts';
import type { TestDb } from './test-db.ts';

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

/** The agents and the threads, started as `server.ts` starts them, on the harnesses and the workspace of a test. */
export function startThreadServices({ db }: TestDb, choice: HarnessChoice, workspace: Workspace) {
  const connections = new Connections();
  const agentService = createAgentService(db, {
    beforeDelete: (agentId) => {
      service.moveToBuiltIn(agentId);
    }
  });
  const { service, registry, commands, close } = startThreads({
    db,
    agents: agentService,
    choice,
    workspace,
    tell: (connectionId, event) => {
      connections.tell(connectionId, event);
    }
  });
  // One front for each thread, as a client keeps one connection: it knows the connections it subscribed.
  const fronts = new Map<string, TestThread>();
  return {
    registry,
    agentService,
    threads: service,
    commands,
    connections,
    close,
    open: (threadId: string): TestThread => {
      const front = fronts.get(threadId) ?? new TestThread(threadId, { registry, threads: service, connections });
      fronts.set(threadId, front);
      return front;
    },
    /** How many threads have an actor now. */
    liveCount: () => Object.keys(registry.getSnapshot().context.threads).length
  };
}
