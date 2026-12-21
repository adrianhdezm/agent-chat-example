import type { HarnessId, ServerEvent, ThreadMessage, Turn } from '@cortex/protocol';

import type { ThreadAgentInput, ThreadRow } from '../db/schemas/thread.schema.ts';
import { historyOf } from '../helpers/thread-history.helper.ts';
import { toThreadMessage } from '../helpers/thread-row.helper.ts';
import { hasUnseenEnd, titleFrom } from '../helpers/thread.helper.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';
import type { JsonValue } from '../models/harness.model.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

type ToolStarted = Omit<Extract<ServerEvent, { type: 'tool_started' }>, 'type' | 'threadId' | 'seq'>;

/**
 * What a live thread keeps and tells: each fact is saved through the DAOs, then told to the clients that follow the thread, so that
 * nobody is told what is not saved. It decides nothing: the actor says what happened.
 */
export class LiveThreadJournal {
  readonly #threadId: string;
  readonly #daos: ThreadDaos;
  readonly #subscribers = new Set<Subscriber>();

  constructor(threadId: string, daos: ThreadDaos) {
    this.#threadId = threadId;
    this.#daos = daos;
  }

  get hasSubscribers(): boolean {
    return this.#subscribers.size > 0;
  }

  thread(): ThreadRow | null {
    return this.#daos.threadDao.get({ id: this.#threadId });
  }

  hasMessages(): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId: this.#threadId });
  }

  hasUnseenEnd(): boolean {
    const thread = this.thread();
    return thread !== null && hasUnseenEnd(thread);
  }

  /** What continues the agent's session, when it was saved. */
  savedSession(): { readonly harness: HarnessId; readonly resumeState: JsonValue } | null {
    return this.#daos.threadSessionDao.get({ threadId: this.#threadId });
  }

  /** Adds a client, which is sent what the thread has so far with what only the actor knows, then every new event. */
  subscribe(
    subscriber: Subscriber,
    live: Pick<Extract<ServerEvent, { type: 'subscribed' }>, 'isWorking' | 'partialReply' | 'queuedMessages'>
  ): void {
    this.#subscribers.add(subscriber);
    subscriber({ type: 'subscribed', threadId: this.#threadId, ...historyOf(this.#threadId, this.#daos), ...live });
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Lets go of every client, without a word. */
  unsubscribeAll(): void {
    this.#subscribers.clear();
  }

  /** Tells what is not saved: what holds the agent up, the reply so far, a message that waits, or that the thread is gone. */
  tell(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }

  /** Saves a message, with the `send` that said it; an untitled thread takes its title from the first user message. */
  addMessage(role: ThreadMessage['role'], content: string, commandId: string | null = null): void {
    const threadId = this.#threadId;
    const message = this.#daos.threadMessageDao.create({ threadId, role, content, commandId });
    if (role === 'user' && this.thread()?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    this.tell({ type: 'message_added', threadId, message: toThreadMessage(message) });
  }

  /** Marks the turn under way, so that one the server is stopped in is known for one when it starts again. */
  startTurn(): void {
    this.#daos.threadDao.update({ id: this.#threadId, activeTurnStartedAt: new Date() });
    this.tell({ type: 'turn_started', threadId: this.#threadId });
  }

  /** Marks the turn over, and seen when someone follows the thread now. */
  finishWork(): void {
    const now = new Date();
    const seen = this.hasSubscribers ? { lastSeenAt: now } : {};
    this.#daos.threadDao.update({ id: this.#threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...seen });
  }

  /** Saves what the turn took, and tells how it ended. */
  endTurn(turn: Turn): void {
    const threadId = this.#threadId;
    const { seq } = this.#daos.threadTurnDao.create({ threadId, ...turn });
    this.tell({ type: 'turn_ended', threadId, ...turn, seq });
  }

  startTool(tool: ToolStarted): void {
    const threadId = this.#threadId;
    const { seq } = this.#daos.threadToolCallDao.create({ threadId, ...tool });
    this.tell({ type: 'tool_started', threadId, ...tool, seq });
  }

  finishTool(toolUseId: string, isError: boolean): void {
    const threadId = this.#threadId;
    this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
    this.tell({ type: 'tool_finished', threadId, toolUseId, isError });
  }

  markSeen(): void {
    this.#daos.threadDao.update({ id: this.#threadId, lastSeenAt: new Date() });
  }

  /** Gives the thread the agent it is to be with. */
  choose(columns: Partial<ThreadAgentInput>): void {
    this.#daos.threadDao.update({ id: this.#threadId, ...columns });
  }

  saveSession(harness: HarnessId, resumeState: JsonValue): void {
    this.#daos.threadSessionDao.save({ threadId: this.#threadId, harness, resumeState });
  }

  /** Forgets what continued the session, and tells that the agent goes on without what was said. */
  resetSession(message: string): void {
    this.#daos.threadSessionDao.delete({ threadId: this.#threadId });
    this.tell({ type: 'agent_reset', threadId: this.#threadId, message });
  }
}
