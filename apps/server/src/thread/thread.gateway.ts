import type { ClientCommand } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import type { Gateway } from '../platform/transport/socket/gateway.interface.ts';
import type { ThreadService } from './thread.service.ts';

type Command<T extends ClientCommand['type']> = Extract<ClientCommand, { type: T }>;

/**
 * What the clients ask of the threads over the socket. A client follows one thread at a time: opening another leaves the one before.
 * It knows which, and refuses a command for another; the rest is for `ThreadService` to do or refuse.
 */
export class ThreadGateway implements Gateway {
  readonly #threadService: ThreadService;
  /** The thread each client follows, by the id of its connection. */
  readonly #following = new Map<string, string>();

  constructor(threadService: ThreadService) {
    this.#threadService = threadService;
  }

  handleCommand(command: ClientCommand, connectionId: string): void {
    switch (command.type) {
      case 'subscribe':
        this.#subscribe(command, connectionId);
        break;
      case 'look':
        this.#look(command, connectionId);
        break;
      case 'send':
        this.#send(command, connectionId);
        break;
      case 'stop':
        this.#stop(command, connectionId);
        break;
      case 'rewind':
        this.#rewind(command, connectionId);
        break;
      case 'update_skills':
        this.#updateSkills(command, connectionId);
        break;
      case 'send_now':
        this.#sendNow(command, connectionId);
        break;
      case 'unqueue':
        this.#unqueue(command, connectionId);
        break;
    }
  }

  handleDisconnect(connectionId: string): void {
    const threadId = this.#following.get(connectionId);
    this.#following.delete(connectionId);
    if (threadId !== undefined) {
      this.#threadService.unsubscribe(threadId, connectionId);
    }
  }

  /** Follows the thread, leaving the one before, unless it is gone: then the client stays with the one it follows. */
  #subscribe({ threadId, isLooking }: Command<'subscribe'>, connectionId: string): void {
    this.#threadService.requireThread(threadId);
    this.handleDisconnect(connectionId);
    this.#following.set(connectionId, threadId);
    this.#threadService.subscribe(threadId, connectionId, isLooking);
  }

  #look({ threadId, isLooking }: Command<'look'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.look(threadId, connectionId, isLooking);
  }

  #send({ threadId, content, fileIds, commandId, agentId, model, effort, rewindTo }: Command<'send'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.send(threadId, { content, fileIds, commandId, agentId, model, effort, rewindTo });
  }

  #stop({ threadId }: Command<'stop'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.stop(threadId);
  }

  #rewind({ threadId, messageId }: Command<'rewind'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.rewind(threadId, messageId);
  }

  #updateSkills({ threadId }: Command<'update_skills'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.updateSkills(threadId);
  }

  #sendNow({ threadId, sendId }: Command<'send_now'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.sendNow(threadId, sendId);
  }

  #unqueue({ threadId, sendId, keepFiles }: Command<'unqueue'>, connectionId: string): void {
    this.#requireFollowed(threadId, connectionId);
    this.#threadService.unqueue(threadId, sendId, keepFiles);
  }

  /** A client was sent what the thread it follows has, so only of that one can it follow what a command does. */
  #requireFollowed(threadId: string, connectionId: string): void {
    if (this.#following.get(connectionId) !== threadId) {
      // That it is gone says more than that it is not open.
      this.#threadService.requireThread(threadId);
      throw new ConflictError('Open this thread before you send to it.');
    }
  }
}
