import { randomUUID } from 'node:crypto';

import type { Thread, ThreadMessage } from '@agent-chat/protocol';

const DEFAULT_TITLE = 'New Thread';
const TITLE_LENGTH = 50;

/** A message before the store gives it an id, its thread and a time. */
export type NewThreadMessage = Pick<ThreadMessage, 'role' | 'content'>;

interface Entry {
  thread: Thread;
  /** Whether the title was given or taken from a message, not the default one. */
  hasOwnTitle: boolean;
  readonly messages: ThreadMessage[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** The threads and their messages, in memory: everything is lost when the server stops. */
export class ThreadStore {
  readonly #entries = new Map<string, Entry>();

  createThread(title?: string): Thread {
    const now = new Date().toISOString();
    const thread: Thread = { id: randomUUID(), title: title ?? DEFAULT_TITLE, createdAt: now, updatedAt: now };
    this.#entries.set(thread.id, { thread, hasOwnTitle: title !== undefined, messages: [] });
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
    const added: ThreadMessage = { ...message, id: randomUUID(), threadId, createdAt: new Date().toISOString() };
    entry.messages.push(added);
    entry.thread = { ...entry.thread, updatedAt: added.createdAt };
    if (added.role === 'user' && !entry.hasOwnTitle) {
      entry.thread.title = titleFrom(added.content);
      entry.hasOwnTitle = true;
    }
    return added;
  }
}
