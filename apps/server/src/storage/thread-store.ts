import { randomUUID } from 'node:crypto';

import type { Thread, ThreadMessage, ThreadTurn, TokenUsage, Turn } from '@agent-chat/protocol';

const DEFAULT_TITLE = 'New Thread';
const TITLE_LENGTH = 50;

/** A thread as it is saved: its status is that of its agent, which the store does not know. */
export type StoredThread = Omit<Thread, 'status'>;

/** A message before the store gives it an id, its thread and a time. */
export type NewThreadMessage = Pick<ThreadMessage, 'role' | 'content'>;

interface Entry {
  thread: StoredThread;
  /** Whether the title was given or taken from a message, not the default one. */
  hasOwnTitle: boolean;
  readonly messages: ThreadMessage[];
  readonly turns: ThreadTurn[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

function addUsage(total: TokenUsage, turn: TokenUsage): TokenUsage {
  return {
    inputTokens: total.inputTokens + turn.inputTokens,
    cachedInputTokens: total.cachedInputTokens + turn.cachedInputTokens,
    outputTokens: total.outputTokens + turn.outputTokens
  };
}

/** The threads, their messages and their turns, in memory: everything is lost when the server stops. */
export class ThreadStore {
  readonly #entries = new Map<string, Entry>();

  createThread(title?: string): StoredThread {
    const now = new Date().toISOString();
    const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
    const thread: StoredThread = { id: randomUUID(), title: title ?? DEFAULT_TITLE, createdAt: now, updatedAt: now, usage };
    this.#entries.set(thread.id, { thread, hasOwnTitle: title !== undefined, messages: [], turns: [] });
    return thread;
  }

  getThread(id: string): StoredThread | undefined {
    return this.#entries.get(id)?.thread;
  }

  /** Every thread, the most recently active first. */
  listThreads(): StoredThread[] {
    return [...this.#entries.values()].map(({ thread }) => thread).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Whether there was a thread to delete. */
  deleteThread(id: string): boolean {
    return this.#entries.delete(id);
  }

  getMessages(threadId: string): readonly ThreadMessage[] {
    return this.#entries.get(threadId)?.messages ?? [];
  }

  getTurns(threadId: string): readonly ThreadTurn[] {
    return this.#entries.get(threadId)?.turns ?? [];
  }

  /** Adds a turn that has ended, after the messages so far, and its tokens to those of the thread. */
  addTurn(threadId: string, turn: Turn): void {
    const entry = this.#getEntry(threadId);
    entry.turns.push({ ...turn, lastMessageId: entry.messages.at(-1)?.id ?? null });
    entry.thread = { ...entry.thread, usage: addUsage(entry.thread.usage, turn) };
  }

  /** Adds a message and marks the thread active; an untitled thread takes its title from the first user message. */
  addMessage(threadId: string, message: NewThreadMessage): ThreadMessage {
    const entry = this.#getEntry(threadId);
    const added: ThreadMessage = { ...message, id: randomUUID(), threadId, createdAt: new Date().toISOString() };
    entry.messages.push(added);
    entry.thread = { ...entry.thread, updatedAt: added.createdAt };
    if (added.role === 'user' && !entry.hasOwnTitle) {
      entry.thread.title = titleFrom(added.content);
      entry.hasOwnTitle = true;
    }
    return added;
  }

  #getEntry(threadId: string): Entry {
    const entry = this.#entries.get(threadId);
    if (!entry) {
      throw new Error(`Thread ${threadId} not found`);
    }
    return entry;
  }
}
