import type { HarnessId, ServerEvent, ThreadMessage, ThreadStatus, Turn } from '@cortex/protocol';

import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { type ThreadChoice, chooseFor, refuseOther } from '../helpers/thread-choice.helper.ts';
import { historyOf } from '../helpers/thread-history.helper.ts';
import { toThreadMessage } from '../helpers/thread-row.helper.ts';
import { threadStatus, titleFrom } from '../helpers/thread.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import type { Harness, JsonValue } from '../models/harness.model.ts';
import type { ThreadDaos } from '../models/thread-runtime.model.ts';

type Event<T extends ServerEvent['type']> = Extract<ServerEvent, { type: T }>;
type ToolStarted = Omit<Event<'tool_started'>, 'type' | 'threadId' | 'seq'>;
type ThreadHistory = Pick<Event<'subscribed'>, 'messages' | 'turns' | 'toolCalls'>;

/**
 * What the live threads keep, and the rules they keep it by: the only way an actor reads or writes what is saved. Each write gives back
 * the event that says what was saved, for the actor to tell its clients, so that nobody is told what is not saved. It holds nothing
 * itself: each call names its thread.
 */
export class LiveThreadService {
  readonly #daos: ThreadDaos;

  constructor(daos: ThreadDaos) {
    this.#daos = daos;
  }

  thread(threadId: string): ThreadRow | null {
    return this.#daos.threadDao.get({ id: threadId });
  }

  /** The thread's status, with whether its actor is on a turn, which only the actor knows. */
  status(threadId: string, isWorking: boolean): ThreadStatus {
    const thread = this.thread(threadId);
    return thread ? threadStatus(thread, isWorking) : 'waiting';
  }

  /** What is saved of the thread, as the clients get it: what was said, the turns that ended and the tool calls. */
  history(threadId: string): ThreadHistory {
    return historyOf(threadId, this.#daos);
  }

  hasMessages(threadId: string): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId });
  }

  /** What continues the agent's session, when it was saved. */
  savedSession(threadId: string): { readonly harness: HarnessId; readonly resumeState: JsonValue } | null {
    return this.#daos.threadSessionDao.get({ threadId });
  }

  /**
   * Gives the thread the agent a message chooses while nothing has been said in it. Throws `ConflictError`, which says why, when it
   * cannot, and then changes nothing. Whether the thread is with another agent now.
   */
  choose(threadId: string, choice: ThreadChoice, harnesses: ReadonlyMap<HarnessId, Harness>): boolean {
    const thread = this.thread(threadId);
    if (!thread) {
      return false;
    }
    const chosen = this.hasMessages(threadId) ? refuseOther(thread, choice) : chooseFor(thread, choice, { ...this.#daos, harnesses });
    if (typeof chosen === 'string') {
      throw new ConflictError(chosen);
    }
    if (chosen === undefined || Object.keys(chosen).length === 0) {
      return false;
    }
    this.#daos.threadDao.update({ id: threadId, ...chosen });
    return true;
  }

  /** Saves a message, with the `send` that said it; an untitled thread takes its title from the first user message. */
  addMessage(threadId: string, role: ThreadMessage['role'], content: string, commandId: string | null = null): Event<'message_added'> {
    const message = this.#daos.threadMessageDao.create({ threadId, role, content, commandId });
    if (role === 'user' && this.thread(threadId)?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    return { type: 'message_added', threadId, message: toThreadMessage(message) };
  }

  /** Marks the turn under way, so that one the server is stopped in is known for one when it starts again. */
  startTurn(threadId: string): Event<'turn_started'> {
    this.#daos.threadDao.update({ id: threadId, activeTurnStartedAt: new Date() });
    return { type: 'turn_started', threadId };
  }

  /** Marks the turn over, and seen when someone follows the thread now. */
  finishWork(threadId: string, isSeen: boolean): void {
    const now = new Date();
    this.#daos.threadDao.update({ id: threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...(isSeen ? { lastSeenAt: now } : {}) });
  }

  /** Saves what the turn took. */
  endTurn(threadId: string, turn: Turn): Event<'turn_ended'> {
    const { seq } = this.#daos.threadTurnDao.create({ threadId, ...turn });
    return { type: 'turn_ended', threadId, ...turn, seq };
  }

  startTool(threadId: string, tool: ToolStarted): Event<'tool_started'> {
    const { seq } = this.#daos.threadToolCallDao.create({ threadId, ...tool });
    return { type: 'tool_started', threadId, ...tool, seq };
  }

  finishTool(threadId: string, toolUseId: string, isError: boolean): Event<'tool_finished'> {
    this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
    return { type: 'tool_finished', threadId, toolUseId, isError };
  }

  /** Marks what the agent finished as seen, when it was not yet. Whether it was not. */
  markSeen(threadId: string): boolean {
    if (this.status(threadId, false) !== 'finished') {
      return false;
    }
    this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
    return true;
  }

  saveSession(threadId: string, harness: HarnessId, resumeState: JsonValue): void {
    this.#daos.threadSessionDao.save({ threadId, harness, resumeState });
  }

  /** Forgets what continued the session: the agent goes on without what was said. */
  resetSession(threadId: string, message: string): Event<'agent_reset'> {
    this.#daos.threadSessionDao.delete({ threadId });
    return { type: 'agent_reset', threadId, message };
  }
}
