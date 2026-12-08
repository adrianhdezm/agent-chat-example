import { randomUUID } from 'node:crypto';

import type { Conversation, ConversationMessage, ToolUseMessage } from '@agent-chat/shared';

const DEFAULT_TITLE = 'New Conversation';
const TITLE_LENGTH = 50;

type WithoutIdentity<T> = T extends unknown ? Omit<T, 'id' | 'conversationId' | 'timestamp'> : never;
/** A message before the store gives it an id, its conversation and a time. */
export type NewConversationMessage = WithoutIdentity<ConversationMessage>;

interface Entry {
  conversation: Conversation;
  readonly messages: ConversationMessage[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** The conversations and their messages, in memory: everything is lost when the server stops. */
export class ConversationStore {
  readonly #entries = new Map<string, Entry>();

  createConversation(title = DEFAULT_TITLE): Conversation {
    const now = new Date().toISOString();
    const conversation: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now };
    this.#entries.set(conversation.id, { conversation, messages: [] });
    return conversation;
  }

  getConversation(id: string): Conversation | undefined {
    return this.#entries.get(id)?.conversation;
  }

  /** Every conversation, the most recently active first. */
  listConversations(): Conversation[] {
    return [...this.#entries.values()].map(({ conversation }) => conversation).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Whether there was a conversation to delete. */
  deleteConversation(id: string): boolean {
    return this.#entries.delete(id);
  }

  getMessages(conversationId: string): readonly ConversationMessage[] {
    return this.#entries.get(conversationId)?.messages ?? [];
  }

  /** Adds a message and marks the conversation active; an untitled conversation takes its title from the first user message. */
  addMessage(conversationId: string, message: NewConversationMessage): ConversationMessage {
    const entry = this.#entries.get(conversationId);
    if (!entry) {
      throw new Error(`Conversation ${conversationId} not found`);
    }
    const added: ConversationMessage = { ...message, id: randomUUID(), conversationId, timestamp: new Date().toISOString() };
    entry.messages.push(added);
    const title = added.role === 'user' && entry.conversation.title === DEFAULT_TITLE ? titleFrom(added.content) : entry.conversation.title;
    entry.conversation = { ...entry.conversation, title, updatedAt: added.timestamp };
    return added;
  }

  /** Replaces what the agent said, as it goes on writing; undefined when the conversation has no such message. */
  setText(conversationId: string, messageId: string, content: string): ConversationMessage | undefined {
    return this.#replace(conversationId, messageId, (message) => (message.role === 'assistant' ? { ...message, content } : undefined));
  }

  /** Records how a tool call ended; undefined when the conversation has no such call. */
  endToolUse(conversationId: string, messageId: string, end: Pick<ToolUseMessage, 'status' | 'output'>): ConversationMessage | undefined {
    return this.#replace(conversationId, messageId, (message) => (message.role === 'tool_use' ? { ...message, ...end } : undefined));
  }

  #replace(
    conversationId: string,
    messageId: string,
    change: (message: ConversationMessage) => ConversationMessage | undefined
  ): ConversationMessage | undefined {
    const messages = this.#entries.get(conversationId)?.messages ?? [];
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
