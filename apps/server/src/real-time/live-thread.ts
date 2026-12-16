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
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  #partialReply = '';
  /** Messages the agent has that wait for their turn, saved when it starts: saved at once, they would come before the reply they wait for. */
  #queuedMessages: string[] = [];

  constructor(threadId: string, store: ThreadStore, startAgent: StartAgent) {
    this.#threadId = threadId;
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Sends the messages so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    subscriber({
      type: 'subscribed',
      threadId: this.#threadId,
      messages: [...this.#store.getMessages(this.#threadId)],
      isWorking: this.#isWorking,
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply,
      queuedMessages: [...this.#queuedMessages]
    });
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Passes a message to the agent, which takes it up after its current turn when it is still on one. */
  send(content: string): void {
    this.#queuedMessages.push(content);
    if (this.#isWorking) {
      this.#broadcast({ type: 'message_queued', threadId: this.#threadId, content });
    } else {
      this.#startTurn();
    }
    try {
      this.#ensureAgent().send(content);
    } catch (err) {
      logger.error({ err, threadId: this.#threadId }, 'agent did not start');
      this.#fail('The agent could not be started');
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
        this.#fail('The agent could not be stopped');
      }
    }
  }

  /** Tells whoever follows the thread that it was deleted, then closes it. */
  closeAsDeleted(): void {
    this.#broadcast({ type: 'thread_deleted', threadId: this.#threadId });
    this.close();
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
      this.#fail('The agent stopped unexpectedly. Your next message starts a new one, which does not know this thread.');
    }
  }

  #handle(event: AgentEvent): void {
    const threadId = this.#threadId;
    // Also a turn the server did not see coming: a message sent just as the one before ended can start one.
    if (event.type !== 'turn_ended') {
      this.#startTurn();
    }
    if (event.type !== 'text_delta') {
      this.#partialReply = '';
    }
    switch (event.type) {
      case 'text_delta':
        this.#addToReply(event.text);
        break;
      case 'text': {
        const message = this.#store.addMessage(threadId, { role: 'assistant', content: event.text });
        this.#broadcast({ type: 'message_added', threadId, message });
        break;
      }
      case 'tool_started': {
        const { toolUseId, toolName, toolInput } = event;
        this.#broadcast({ type: 'tool_started', threadId, toolUseId, toolName, toolInput });
        break;
      }
      case 'tool_finished':
        this.#broadcast({ type: 'tool_finished', threadId, toolUseId: event.toolUseId, isError: event.isError });
        break;
      case 'turn_ended': {
        const { outcome, durationMs, costUsd } = event;
        this.#isWorking = false;
        this.#broadcast({ type: 'turn_ended', threadId, outcome, durationMs, costUsd });
        // A message that waited for this turn starts the next at once.
        if (event.isNextTurnQueued) {
          this.#startTurn();
        }
        break;
      }
    }
  }

  /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
  #addToReply(text: string): void {
    const wasShown = this.#partialReply.trim() !== '';
    this.#partialReply += text;
    if (this.#partialReply.trim() !== '') {
      this.#broadcast({ type: 'message_delta', threadId: this.#threadId, text: wasShown ? text : this.#partialReply });
    }
  }

  /** Says the messages that waited, which the turn takes up: the agent may take several in one. */
  #startTurn(): void {
    if (!this.#isWorking) {
      this.#isWorking = true;
      this.#addQueuedMessages();
      this.#broadcast({ type: 'turn_started', threadId: this.#threadId });
    }
  }

  #addQueuedMessages(): void {
    const queued = this.#queuedMessages.splice(0);
    for (const content of queued) {
      const message = this.#store.addMessage(this.#threadId, { role: 'user', content });
      this.#broadcast({ type: 'message_added', threadId: this.#threadId, message });
    }
  }

  /** What waited was said all the same, though the agent that had it is gone. */
  #fail(message: string): void {
    this.#isWorking = false;
    this.#partialReply = '';
    this.#addQueuedMessages();
    this.#broadcast({ type: 'agent_failed', threadId: this.#threadId, message });
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
