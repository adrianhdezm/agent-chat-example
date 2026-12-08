import { randomUUID } from 'node:crypto';

import type { Thread, ThreadMessage, ToolUseMessage } from '@agent-chat/shared';

const DEFAULT_TITLE = 'New Thread';
const TITLE_LENGTH = 50;

type WithoutIdentity<T> = T extends unknown ? Omit<T, 'id' | 'threadId' | 'timestamp'> : never;
/** A message before the store gives it an id, its thread and a time. */
export type NewThreadMessage = WithoutIdentity<ThreadMessage>;

interface Entry {
  thread: Thread;
  readonly messages: ThreadMessage[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** The threads and their messages, in memory: everything is lost when the server stops. */
export class ThreadStore {
  readonly #entries = new Map<string, Entry>();

  createThread(title = DEFAULT_TITLE): Thread {
    const now = new Date().toISOString();
    const thread: Thread = { id: randomUUID(), title, createdAt: now, updatedAt: now };
    this.#entries.set(thread.id, { thread, messages: [] });
    return thread;
  }

  getThread(id: string): Thread | undefined {
    return this.#entries.get(id)?.thread;
  }

  /** Every thread, the most recently active first. */
  listThreads(): Thread[] {
    return [...this.#entries.values()].map(({ thread }) => thread).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Whether there was a thread to delete. */
  deleteThread(id: string): boolean {
    return this.#entries.delete(id);
  }

  getMessages(threadId: string): readonly ThreadMessage[] {
    return this.#entries.get(threadId)?.messages ?? [];
  }

  /** Adds a message and marks the thread active; an untitled thread takes its title from the first user message. */
  addMessage(threadId: string, message: NewThreadMessage): ThreadMessage {
    const entry = this.#entries.get(threadId);
    if (!entry) {
      throw new Error(`Thread ${threadId} not found`);
    }
    const added: ThreadMessage = { ...message, id: randomUUID(), threadId, timestamp: new Date().toISOString() };
    entry.messages.push(added);
    const title = added.role === 'user' && entry.thread.title === DEFAULT_TITLE ? titleFrom(added.content) : entry.thread.title;
    entry.thread = { ...entry.thread, title, updatedAt: added.timestamp };
    return added;
  }

  /** Replaces what the agent said, as it goes on writing; undefined when the thread has no such message. */
  setText(threadId: string, messageId: string, content: string): ThreadMessage | undefined {
    return this.#replace(threadId, messageId, (message) => (message.role === 'assistant' ? { ...message, content } : undefined));
  }

  /** Records how a tool call ended; undefined when the thread has no such call. */
  endToolUse(threadId: string, messageId: string, end: Pick<ToolUseMessage, 'status' | 'output'>): ThreadMessage | undefined {
    return this.#replace(threadId, messageId, (message) => (message.role === 'tool_use' ? { ...message, ...end } : undefined));
  }

  #replace(threadId: string, messageId: string, change: (message: ThreadMessage) => ThreadMessage | undefined): ThreadMessage | undefined {
    const messages = this.#entries.get(threadId)?.messages ?? [];
    // From the end, where the message being written is.
    const index = messages.findLastIndex(({ id }) => id === messageId);
    const message = messages[index];
    const changed = message && change(message);
    if (changed) {
      messages[index] = changed;
    }
    return changed;
  }
}
