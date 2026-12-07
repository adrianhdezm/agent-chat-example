import type { StartAgent } from '../models/agent.model.ts';
import { ChatSession } from './chat-session.ts';
import type { ChatStore } from './chat-store.ts';

/** The live session of each chat, created the first time someone opens it. */
export class ChatSessions {
  readonly #sessions = new Map<string, ChatSession>();
  readonly #store: ChatStore;
  readonly #startAgent: StartAgent;

  constructor(store: ChatStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** The chat's session, or undefined when there is no such chat. */
  open(chatId: string): ChatSession | undefined {
    const existing = this.#sessions.get(chatId);
    if (existing || !this.#store.getChat(chatId)) {
      return existing;
    }
    const session = new ChatSession(chatId, this.#store, this.#startAgent);
    this.#sessions.set(chatId, session);
    return session;
  }

  close(chatId: string): void {
    this.#sessions.get(chatId)?.close();
    this.#sessions.delete(chatId);
  }

  closeAll(): void {
    for (const chatId of [...this.#sessions.keys()]) {
      this.close(chatId);
    }
  }
}
