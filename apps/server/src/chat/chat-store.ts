import { randomUUID } from 'node:crypto';

import type { Chat, ChatMessage, ToolUseMessage } from '@agent-chat/shared';

const DEFAULT_TITLE = 'New Chat';
const TITLE_LENGTH = 50;

type WithoutIdentity<T> = T extends unknown ? Omit<T, 'id' | 'chatId' | 'timestamp'> : never;
/** A message before the store gives it an id, its chat and a time. */
export type NewChatMessage = WithoutIdentity<ChatMessage>;

interface Entry {
  chat: Chat;
  readonly messages: ChatMessage[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** The chats and their messages, in memory: everything is lost when the server stops. */
export class ChatStore {
  readonly #entries = new Map<string, Entry>();

  createChat(title = DEFAULT_TITLE): Chat {
    const now = new Date().toISOString();
    const chat: Chat = { id: randomUUID(), title, createdAt: now, updatedAt: now };
    this.#entries.set(chat.id, { chat, messages: [] });
    return chat;
  }

  getChat(id: string): Chat | undefined {
    return this.#entries.get(id)?.chat;
  }

  /** Every chat, the most recently active first. */
  listChats(): Chat[] {
    return [...this.#entries.values()].map(({ chat }) => chat).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Whether there was a chat to delete. */
  deleteChat(id: string): boolean {
    return this.#entries.delete(id);
  }

  getMessages(chatId: string): readonly ChatMessage[] {
    return this.#entries.get(chatId)?.messages ?? [];
  }

  /** Adds a message and marks the chat active; an untitled chat takes its title from the first user message. */
  addMessage(chatId: string, message: NewChatMessage): ChatMessage {
    const entry = this.#entries.get(chatId);
    if (!entry) {
      throw new Error(`Chat ${chatId} not found`);
    }
    const added: ChatMessage = { ...message, id: randomUUID(), chatId, timestamp: new Date().toISOString() };
    entry.messages.push(added);
    const title = added.role === 'user' && entry.chat.title === DEFAULT_TITLE ? titleFrom(added.content) : entry.chat.title;
    entry.chat = { ...entry.chat, title, updatedAt: added.timestamp };
    return added;
  }

  /** Replaces what the agent said, as it goes on writing; undefined when the chat has no such message. */
  setText(chatId: string, messageId: string, content: string): ChatMessage | undefined {
    return this.#replace(chatId, messageId, (message) => (message.role === 'assistant' ? { ...message, content } : undefined));
  }

  /** Records how a tool call ended; undefined when the chat has no such call. */
  endToolUse(chatId: string, messageId: string, end: Pick<ToolUseMessage, 'status' | 'output'>): ChatMessage | undefined {
    return this.#replace(chatId, messageId, (message) => (message.role === 'tool_use' ? { ...message, ...end } : undefined));
  }

  #replace(chatId: string, messageId: string, change: (message: ChatMessage) => ChatMessage | undefined): ChatMessage | undefined {
    const messages = this.#entries.get(chatId)?.messages ?? [];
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
