import type { ServerEvent } from '@agent-chat/shared';

import { logger } from '../logger.ts';
import type { Agent, AgentEvent, EndedToolStatus, StartAgent } from '../models/agent.model.ts';
import type { ChatStore, NewChatMessage } from './chat-store.ts';

/** How long a stopped agent has to settle before its process is ended instead. */
const STOP_TIMEOUT_MS = 5000;

/** Receives every event of the chat it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** One chat's conversation with its agent, which starts with the first message and then stays up between turns. */
export class ChatSession {
  readonly #chatId: string;
  readonly #store: ChatStore;
  readonly #startAgent: StartAgent;
  readonly #subscribers = new Set<Subscriber>();
  /** The message of each tool call still running, by the SDK's id for the call. */
  readonly #runningTools = new Map<string, string>();
  #agent: Agent | undefined;
  #sdkSessionId: string | undefined;
  #isRunning = false;
  #isClosed = false;
  /** Set from a stop until everything has ended. */
  #stopTimeout: NodeJS.Timeout | undefined;

  constructor(chatId: string, store: ChatStore, startAgent: StartAgent) {
    this.#chatId = chatId;
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Sends the conversation so far, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    const messages = [...this.#store.getMessages(this.#chatId)];
    subscriber({ type: 'history', chatId: this.#chatId, messages, isRunning: this.#isRunning });
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /** Starts a turn; returns false, and sends nothing, while the agent is still on the previous one or stopping. */
  send(content: string): boolean {
    if (this.#isRunning || this.#stopTimeout) {
      return false;
    }
    this.#isRunning = true;
    this.#add({ role: 'user', content });
    try {
      this.#ensureAgent().send(content);
    } catch (err) {
      logger.error({ err, chatId: this.#chatId }, 'agent did not start');
      this.#endTurn('The agent could not be started');
    }
    return true;
  }

  /** Stops the turn and any background command. An agent that does not settle in time is ended, and resumed when needed. */
  stop(): void {
    const agent = this.#agent;
    if (!agent || this.#stopTimeout || (!this.#isRunning && this.#runningTools.size === 0)) {
      return;
    }
    this.#stopTimeout = setTimeout(() => {
      logger.warn({ chatId: this.#chatId }, 'agent did not stop in time');
      agent.close();
    }, STOP_TIMEOUT_MS);
    agent.stop().catch((err: unknown) => {
      logger.warn({ err, chatId: this.#chatId }, 'agent refused to stop');
    });
  }

  /** Ends the agent, mid-turn if need be, and tells whoever still has the chat open. */
  close(): void {
    this.#isClosed = true;
    clearTimeout(this.#stopTimeout);
    this.#agent?.close();
    this.#broadcast({ type: 'error', chatId: this.#chatId, message: 'This chat was closed' });
    this.#subscribers.clear();
  }

  #ensureAgent(): Agent {
    if (!this.#agent) {
      // After an agent died, the next one resumes its SDK session, so it still knows the conversation.
      this.#agent = this.#startAgent({ resume: this.#sdkSessionId });
      void this.#follow(this.#agent);
    }
    return this.#agent;
  }

  async #follow(agent: Agent): Promise<void> {
    try {
      for await (const event of agent.events) {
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
      this.#handleAgentEnd();
    }
  }

  #handleAgentEnd(): void {
    this.#agent = undefined;
    // Its commands ended with its process.
    for (const toolUseId of [...this.#runningTools.keys()]) {
      this.#endTool(toolUseId, 'stopped', null);
    }
    if (this.#isRunning) {
      // The SDK's own message is for the log: it carries the process's raw stderr.
      this.#endTurn(this.#stopTimeout ? null : 'The agent stopped unexpectedly. Send your message again to continue.');
    }
    this.#settleStop();
  }

  #handle(event: AgentEvent): void {
    // Text and tool calls mean a turn even without `send`: the agent starts one when a background command finishes.
    switch (event.type) {
      case 'text':
        this.#isRunning = true;
        this.#add({ role: 'assistant', content: event.text });
        break;
      case 'tool_start': {
        this.#isRunning = true;
        const { toolName, toolInput } = event;
        this.#runningTools.set(event.toolUseId, this.#add({ role: 'tool_use', toolName, toolInput, status: 'running', output: null }));
        break;
      }
      case 'tool_end':
        this.#endTool(event.toolUseId, event.status, event.output);
        break;
      case 'turn_end':
        this.#sdkSessionId = event.sessionId;
        this.#endTurn(event.error);
        break;
    }
    this.#settleStop();
  }

  #endTool(toolUseId: string, status: EndedToolStatus, output: string | null): void {
    const messageId = this.#runningTools.get(toolUseId);
    if (messageId === undefined) {
      return;
    }
    this.#runningTools.delete(toolUseId);
    // The SDK answers a call cut off by a stop with an error meant for the model.
    const wasStopped = this.#stopTimeout !== undefined && status === 'failed';
    const end = wasStopped ? ({ status: 'stopped', output: null } as const) : { status, output };
    const message = this.#store.endToolUse(this.#chatId, messageId, end);
    if (message) {
      this.#broadcast({ type: 'message_updated', chatId: this.#chatId, message });
    }
  }

  #endTurn(error: string | null): void {
    this.#isRunning = false;
    this.#broadcast({ type: 'result', chatId: this.#chatId, error });
  }

  #settleStop(): void {
    if (!this.#isRunning && this.#runningTools.size === 0) {
      clearTimeout(this.#stopTimeout);
      this.#stopTimeout = undefined;
    }
  }

  /** Stores a message, tells everyone, and returns its id. */
  #add(message: NewChatMessage): string {
    const added = this.#store.addMessage(this.#chatId, message);
    this.#broadcast({ type: 'message', chatId: this.#chatId, message: added });
    return added.id;
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
