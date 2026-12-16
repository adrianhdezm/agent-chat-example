import type { ServerEvent, ThreadMessage, ThreadStatus } from '@agent-chat/protocol';

import { hasUnseenEnd, toThreadMessage, toThreadTurn } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { Agent, AgentEvent, StartAgent } from '../models/agent.model.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';

const TITLE_LENGTH = 50;

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/**
 * A thread while the server runs it: its agent, which starts with the first message and then stays up between turns, and the
 * clients that follow it. What was said, what each turn took, and whether a turn is under way or unseen, is saved through the DAOs.
 */
export class LiveThread {
  readonly #threadId: string;
  readonly #daos: ThreadDaos;
  readonly #startAgent: StartAgent;
  readonly #onStatusChange: () => void;
  readonly #subscribers = new Set<Subscriber>();
  #agent: Agent | undefined;
  #isClosed = false;
  #isWorking = false;
  /** Whether the turn the agent is on was asked to stop. */
  #isStopping = false;
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  #partialReply = '';
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for.
   */
  #queuedMessages: string[] = [];

  /** `onStatusChange` is called each time the status may have changed, once what changed with it is saved. */
  constructor(threadId: string, daos: ThreadDaos, startAgent: StartAgent, onStatusChange: () => void) {
    this.#threadId = threadId;
    this.#daos = daos;
    this.#startAgent = startAgent;
    this.#onStatusChange = onStatusChange;
  }

  get status(): ThreadStatus {
    if (this.#isWorking) {
      return 'working';
    }
    return this.#hasUnseenEnd() ? 'finished' : 'waiting';
  }

  /** Sends the messages and turns so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    const threadId = this.#threadId;
    this.#subscribers.add(subscriber);
    subscriber({
      type: 'subscribed',
      threadId,
      messages: this.#daos.threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
      turns: this.#daos.threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
      isWorking: this.#isWorking,
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply,
      queuedMessages: [...this.#queuedMessages]
    });
    if (this.#hasUnseenEnd()) {
      this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
      this.#onStatusChange();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Passes a message to the agent, or keeps it until the turn the agent is on has ended. */
  send(content: string): void {
    if (this.#isWorking) {
      this.#queuedMessages.push(content);
      this.#broadcast({ type: 'message_queued', threadId: this.#threadId, content });
    } else {
      this.#startTurnWith(content);
    }
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  async stop(): Promise<void> {
    const agent = this.#agent;
    if (!agent || !this.#isWorking) {
      return;
    }
    this.#isStopping = true;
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
        // Its thread is deleted by now.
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
      // What waited was said all the same, though no agent will answer it.
      const unanswered = this.#queuedMessages.splice(0);
      for (const content of unanswered) {
        this.#addMessage('user', content);
      }
      // The SDK's own message is for the log: it carries the process's raw stderr.
      this.#fail('The agent stopped unexpectedly. Your next message starts a new one, which does not know this thread.');
    }
  }

  #handle(event: AgentEvent): void {
    const threadId = this.#threadId;
    // Also a turn the agent started unasked; its `turn_started` normally comes first, but nothing promises it.
    if (event.type !== 'turn_ended') {
      this.#markWorking();
    }
    if (event.type !== 'text_delta') {
      this.#partialReply = '';
    }
    switch (event.type) {
      case 'turn_started':
        break;
      case 'text_delta':
        this.#addToReply(event.text);
        break;
      case 'text':
        this.#addMessage('assistant', event.text);
        break;
      case 'tool_started': {
        const { toolUseId, toolName, toolInput } = event;
        this.#broadcast({ type: 'tool_started', threadId, toolUseId, toolName, toolInput });
        break;
      }
      case 'tool_finished':
        // The agent counts a tool that was stopped as failed, but it was cut short: it never finished.
        if (!event.isError || !this.#isStopping) {
          this.#broadcast({ type: 'tool_finished', threadId, toolUseId: event.toolUseId, isError: event.isError });
        }
        break;
      case 'turn_ended': {
        this.#endWork();
        this.#daos.threadTurnDao.create({ threadId, ...event.turn });
        this.#broadcast({ type: 'turn_ended', threadId, ...event.turn });
        this.#onStatusChange();
        const next = this.#queuedMessages.shift();
        if (next !== undefined) {
          this.#startTurnWith(next);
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

  /** Says a message, and has the agent answer it. */
  #startTurnWith(content: string): void {
    this.#addMessage('user', content);
    this.#markWorking();
    try {
      this.#ensureAgent().send(content);
    } catch (err) {
      logger.error({ err, threadId: this.#threadId }, 'agent did not start');
      this.#fail('The agent could not be started');
    }
  }

  #markWorking(): void {
    if (!this.#isWorking) {
      this.#isWorking = true;
      // So that a turn the server is stopped in is known for one when it starts again.
      this.#daos.threadDao.update({ id: this.#threadId, activeTurnStartedAt: new Date() });
      this.#broadcast({ type: 'turn_started', threadId: this.#threadId });
      this.#onStatusChange();
    }
  }

  /** Saves a message; an untitled thread takes its title from the first user message. */
  #addMessage(role: ThreadMessage['role'], content: string): void {
    const threadId = this.#threadId;
    const message = this.#daos.threadMessageDao.create({ threadId, role, content });
    if (role === 'user' && this.#daos.threadDao.get({ id: threadId })?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    this.#broadcast({ type: 'message_added', threadId, message: toThreadMessage(message) });
  }

  #hasUnseenEnd(): boolean {
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    return thread !== null && hasUnseenEnd(thread);
  }

  /** Ends the turn, seen by whoever follows the thread now. An agent that dies between turns has finished nothing. */
  #endWork(): void {
    if (this.#isWorking) {
      const now = new Date();
      const seen = this.#subscribers.size > 0 ? { lastSeenAt: now } : {};
      this.#daos.threadDao.update({ id: this.#threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...seen });
    }
    this.#isWorking = false;
    this.#isStopping = false;
  }

  #fail(message: string): void {
    this.#endWork();
    this.#partialReply = '';
    this.#broadcast({ type: 'agent_failed', threadId: this.#threadId, message });
    this.#onStatusChange();
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
