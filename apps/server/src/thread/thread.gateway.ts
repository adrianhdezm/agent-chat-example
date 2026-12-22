import type { ClientCommand } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict-error.ts';
import type { Gateway } from '../platform/socket/socket-server.ts';
import type { ThreadRegistry } from './thread-registry.actor.ts';
import type { ThreadService } from './thread.service.ts';

type Command<T extends ClientCommand['type']> = Extract<ClientCommand, { type: T }>;

/** What the commands reach the threads through. */
export interface ThreadGatewayDeps {
  readonly threads: ThreadService;
  readonly registry: ThreadRegistry;
}

/**
 * What the clients ask of the threads over the socket. A client follows one thread at a time: opening another leaves the one before.
 * What can be refused is refused here, by a throw, before anything is sent to a thread.
 */
export class ThreadGateway implements Gateway {
  readonly #threads: ThreadService;
  readonly #registry: ThreadRegistry;
  /** The thread each client follows, by the id of its connection. */
  readonly #following = new Map<string, string>();

  constructor({ threads, registry }: ThreadGatewayDeps) {
    this.#threads = threads;
    this.#registry = registry;
  }

  handleCommand(command: ClientCommand, connectionId: string): void {
    switch (command.type) {
      case 'subscribe':
        this.#subscribe(command, connectionId);
        break;
      case 'send':
        this.#send(command, connectionId);
        break;
      case 'stop':
        this.#stop(command, connectionId);
        break;
    }
  }

  handleDisconnect(connectionId: string): void {
    const threadId = this.#following.get(connectionId);
    this.#following.delete(connectionId);
    // Once the server stops, the registry is done and nobody is followed.
    if (threadId !== undefined && this.#registry.getSnapshot().status === 'active') {
      this.#registry.send({ type: 'unsubscribe', threadId, connectionId });
    }
  }

  /** Follows the thread, leaving the one before: sends it as it is, also to a client that follows it already, then every new event. */
  #subscribe({ threadId }: Command<'subscribe'>, connectionId: string): void {
    this.#requireThread(threadId);
    this.handleDisconnect(connectionId);
    this.#following.set(connectionId, threadId);
    this.#registry.send({ type: 'subscribe', threadId, connectionId });
  }

  /** The agent it chooses is taken first, or the message is refused, and nothing is sent. */
  #send({ threadId, content, commandId, agentId }: Command<'send'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threads.choose(threadId, { agentId });
    this.#registry.send({ type: 'send', threadId, content, commandId });
  }

  /** Its `turn_ended` tells everyone that the turn has stopped. */
  #stop({ threadId }: Command<'stop'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#registry.send({ type: 'stop', threadId });
  }

  #requireThread(threadId: string): void {
    if (!this.#threads.row(threadId)) {
      throw new ConflictError('This thread is gone. Start a new one to go on.');
    }
  }

  /** A client was sent what the thread it follows has, so only of that one can it follow what a command does. */
  #requireFollowed(threadId: string, connectionId: string): void {
    this.#requireThread(threadId);
    if (this.#following.get(connectionId) !== threadId) {
      throw new ConflictError('Open this thread before you send to it.');
    }
  }
}
