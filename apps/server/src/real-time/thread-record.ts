import type { ServerEvent, ThreadMessage } from '@cortex/protocol';

import { titleFrom, toThreadMessage, toThreadToolCall, toThreadTurn } from '../helpers/thread-row.helper.ts';
import type { AgentEvent } from '../models/agent.model.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';

type ToolEvent = Extract<AgentEvent, { type: 'tool_started' | 'tool_finished' }>;
type TurnEnd = Extract<AgentEvent, { type: 'turn_ended' }>['turn'];

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** What happens in a thread: saves it through the DAOs, and tells the clients that follow the thread. */
export class ThreadRecord {
  readonly #threadId: string;
  readonly #daos: ThreadDaos;
  readonly #subscribers = new Set<Subscriber>();
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  #partialReply = '';

  constructor(threadId: string, daos: ThreadDaos) {
    this.#threadId = threadId;
    this.#daos = daos;
  }

  /** Whether anyone follows the thread now. */
  get isFollowed(): boolean {
    return this.#subscribers.size > 0;
  }

  /** What has happened so far, and the reply that is being written; a blank one is none yet. */
  get soFar(): Pick<Extract<ServerEvent, { type: 'subscribed' }>, 'messages' | 'turns' | 'toolCalls' | 'partialReply'> {
    const threadId = this.#threadId;
    return {
      messages: this.#daos.threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
      turns: this.#daos.threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
      toolCalls: this.#daos.threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall),
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply
    };
  }

  get hasMessages(): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId: this.#threadId });
  }

  follow(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
  }

  leave(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  leaveAll(): void {
    this.#subscribers.clear();
  }

  tell(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }

  /** Saves a message; an untitled thread takes its title from the first user message. */
  addMessage(role: ThreadMessage['role'], content: string): void {
    const threadId = this.#threadId;
    const message = this.#daos.threadMessageDao.create({ threadId, role, content });
    if (role === 'user' && this.#daos.threadDao.get({ id: threadId })?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    this.tell({ type: 'message_added', threadId, message: toThreadMessage(message) });
  }

  /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
  addToReply(text: string): void {
    const wasShown = this.#partialReply.trim() !== '';
    this.#partialReply += text;
    if (this.#partialReply.trim() !== '') {
      this.tell({ type: 'message_delta', threadId: this.#threadId, text: wasShown ? text : this.#partialReply });
    }
  }

  /** Forgets the reply so far: it came whole, or will not come. */
  dropReply(): void {
    this.#partialReply = '';
  }

  /** Saves the reply so far: said all the same, though the agent will not finish it. */
  keepReply(): void {
    const reply = this.#partialReply;
    this.#partialReply = '';
    if (reply.trim() !== '') {
      this.addMessage('assistant', reply);
    }
  }

  /** Saves and tells what a tool is at. The agent counts one that was stopped as failed, but it was cut short: it never finished. */
  addTool(event: ToolEvent, isStopping: boolean): void {
    const threadId = this.#threadId;
    if (event.type === 'tool_started') {
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      this.#daos.threadToolCallDao.create({ threadId, toolUseId, toolName, nativeToolName, toolInput });
      this.tell({ type: 'tool_started', threadId, toolUseId, toolName, nativeToolName, toolInput });
    } else if (!event.isError || !isStopping) {
      const { toolUseId, isError } = event;
      this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
      this.tell({ type: 'tool_finished', threadId, toolUseId, isError });
    }
  }

  addTurn(turn: TurnEnd): void {
    const threadId = this.#threadId;
    this.#daos.threadTurnDao.create({ threadId, ...turn });
    this.tell({ type: 'turn_ended', threadId, ...turn });
  }
}
