import type { ServerEvent } from '@agent-chat/protocol';

import { logger } from '../logger.ts';
import type { Agent, AgentEvent, StartAgent } from '../models/agent.model.ts';
import type { ThreadStore } from '../storage/thread-store.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/**
 * A thread while the server runs it: its agent, which starts with the first message and then stays up between turns, and the
 * clients that follow it. What was said is in the store.
 */
export class LiveThread {
  readonly #threadId: string;
  readonly #store: ThreadStore;
  readonly #startAgent: StartAgent;
  readonly #subscribers = new Set<Subscriber>();
  #agent: Agent | undefined;
  #isClosed = false;
  #isWorking = false;

  constructor(threadId: string, store: ThreadStore, startAgent: StartAgent) {
    this.#threadId = threadId;
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Sends the messages so far, with whether the agent is working, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    subscriber({
      type: 'history',
      threadId: this.#threadId,
      messages: [...this.#store.getMessages(this.#threadId)],
      isWorking: this.#isWorking
    });
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Passes a message to the agent, which takes it up after its current turn when it is still on one. */
  send(content: string): void {
    this.#store.addMessage(this.#threadId, { role: 'user', content });
    this.#isWorking = true;
    this.#broadcast({ type: 'user_message', threadId: this.#threadId, content });
    try {
      this.#ensureAgent().send(content);
    } catch (err) {
      logger.error({ err, threadId: this.#threadId }, 'agent did not start');
      this.#broadcastError('The agent could not be started');
    }
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  async stop(): Promise<void> {
    const agent = this.#agent;
    if (!agent || !this.#isWorking) {
      return;
    }
    try {
      await agent.interrupt();
    } catch (err) {
      // When the agent has gone, whoever follows its events says so.
      if (this.#agent === agent && !this.#isClosed) {
        logger.error({ err, threadId: this.#threadId }, 'agent did not stop');
        this.#broadcastError('The agent could not be stopped');
      }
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
      void this.#consumeEvents(this.#agent);
    }
    return this.#agent;
  }

  async #consumeEvents(agent: Agent): Promise<void> {
    try {
      for await (const event of agent.events) {
        // Its thread is gone from the store by now.
        if (this.#isClosed) {
          return;
        }
        this.#handle(event);
      }
    } catch (err) {
      if (!this.#isClosed) {
        logger.error({ err, threadId: this.#threadId }, 'agent failed');
      }
    }
    if (!this.#isClosed) {
      this.#agent = undefined;
      // The SDK's own message is for the log: it carries the process's raw stderr.
      this.#broadcastError('The agent stopped unexpectedly. Your next message starts a new one, which does not know this thread.');
    }
  }

  #handle(event: AgentEvent): void {
    const threadId = this.#threadId;
    // Not only since a message: one that waited in the queue starts a turn of its own after the `turn_ended` before it.
    this.#isWorking = event.type !== 'turn_ended';
    switch (event.type) {
      case 'text':
        this.#store.addMessage(threadId, { role: 'assistant', content: event.text });
        this.#broadcast({ type: 'assistant_message', threadId, content: event.text });
        break;
      case 'tool_use':
        this.#broadcast({ type: 'tool_use', threadId, toolName: event.toolName, toolInput: event.toolInput });
        break;
      case 'turn_ended':
        this.#broadcast({ type: 'turn_ended', threadId, outcome: event.outcome });
        break;
    }
  }

  #broadcastError(message: string): void {
    this.#isWorking = false;
    this.#broadcast({ type: 'error', threadId: this.#threadId, message });
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
