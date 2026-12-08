import type { StartAgent } from '../models/agent.model.ts';
import { ConversationSession } from './conversation-session.ts';
import type { ConversationStore } from './conversation-store.ts';

/** The live session of each conversation, created the first time someone opens it. */
export class ConversationSessions {
  readonly #sessions = new Map<string, ConversationSession>();
  readonly #store: ConversationStore;
  readonly #startAgent: StartAgent;

  constructor(store: ConversationStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** The conversation's session, or undefined when there is no such conversation. */
  open(conversationId: string): ConversationSession | undefined {
    const existing = this.#sessions.get(conversationId);
    if (existing || !this.#store.getConversation(conversationId)) {
      return existing;
    }
    const session = new ConversationSession(conversationId, this.#store, this.#startAgent);
    this.#sessions.set(conversationId, session);
    return session;
  }

  close(conversationId: string): void {
    this.#sessions.get(conversationId)?.close();
    this.#sessions.delete(conversationId);
  }

  closeAll(): void {
    for (const conversationId of [...this.#sessions.keys()]) {
      this.close(conversationId);
    }
  }
}
