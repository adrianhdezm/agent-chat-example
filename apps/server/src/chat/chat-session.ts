import type { ServerEvent } from '@agent-chat/shared';

import { logger } from '../logger.ts';
import type { Agent, AgentEvent, StartAgent } from '../models/agent.model.ts';
import type { ChatStore } from './chat-store.ts';

/** Receives every event of the chat it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** One chat's conversation with its agent, which starts with the first message and then stays up between turns. */
export class ChatSession {
  readonly #chatId: string;
  readonly #store: ChatStore;
  readonly #startAgent: StartAgent;
  readonly #subscribers = new Set<Subscriber>();
  #agent: Agent | undefined;
  #isClosed = false;

  constructor(chatId: string, store: ChatStore, startAgent: StartAgent) {
    this.#chatId = chatId;
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Sends the conversation so far, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    subscriber({ type: 'history', chatId: this.#chatId, messages: [...this.#store.getMessages(this.#chatId)] });
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Passes a message to the agent, which takes it up after its current turn when it is still on one. */
  send(content: string): void {
    this.#store.addMessage(this.#chatId, { role: 'user', content });
    this.#broadcast({ type: 'user_message', chatId: this.#chatId, content });
    try {
      this.#ensureAgent().send(content);
    } catch (err) {
      logger.error({ err, chatId: this.#chatId }, 'agent did not start');
      this.#broadcastError('The agent could not be started');
    }
  }

  /** Ends the agent, mid-turn if need be. */
  close(): void {
    this.#isClosed = true;
    this.#agent?.close();
    this.#subscribers.clear();
  }

  #ensureAgent(): Agent {
    if (!this.#agent) {
      this.#agent = this.#startAgent();
      void this.#follow(this.#agent);
    }
    return this.#agent;
  }

  async #follow(agent: Agent): Promise<void> {
    try {
      for await (const event of agent.events) {
        // Its chat is gone from the store by now.
        if (this.#isClosed) {
          return;
        }
        this.#handle(event);
      }
    } catch (err) {
      if (!this.#isClosed) {
        logger.error({ err, chatId: this.#chatId }, 'agent failed');
      }
    }
    if (!this.#isClosed) {
      this.#agent = undefined;
      // The SDK's own message is for the log: it carries the process's raw stderr.
      this.#broadcastError('The agent stopped unexpectedly. Your next message starts a new one, which does not know this conversation.');
    }
  }

  #handle(event: AgentEvent): void {
    const chatId = this.#chatId;
    switch (event.type) {
      case 'text':
        this.#store.addMessage(chatId, { role: 'assistant', content: event.text });
        this.#broadcast({ type: 'assistant_message', chatId, content: event.text });
        break;
      case 'tool_use':
        this.#broadcast({ type: 'tool_use', chatId, toolName: event.toolName, toolInput: event.toolInput });
        break;
      case 'result':
        this.#broadcast({ type: 'result', chatId, success: event.success });
        break;
    }
  }

  #broadcastError(error: string): void {
    this.#broadcast({ type: 'error', chatId: this.#chatId, error });
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
