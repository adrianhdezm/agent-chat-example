import type { ServerEvent, TaskMessage } from '@agent-chat/shared';

import { logger } from '../logger.ts';
import type { Agent, AgentEvent, EndedToolStatus, StartAgent } from '../models/agent.model.ts';
import type { NewTaskMessage, TaskStore } from './task-store.ts';

/** How long a stopped agent has to settle before its process is ended instead. */
const STOP_TIMEOUT_MS = 5000;

/** The text the agent is writing, and its message once there is something to show. */
interface Draft {
  text: string;
  messageId: string | undefined;
}

/** Receives every event of the task it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** One task's conversation with its agent, which starts with the first message and then stays up between turns. */
export class TaskSession {
  readonly #taskId: string;
  readonly #store: TaskStore;
  readonly #startAgent: StartAgent;
  readonly #subscribers = new Set<Subscriber>();
  /** The message of each tool call still running, by the SDK's id for the call. */
  readonly #runningTools = new Map<string, string>();
  #agent: Agent | undefined;
  #draft: Draft | undefined;
  #sdkSessionId: string | undefined;
  #isRunning = false;
  #isClosed = false;
  /** Set from a stop until everything has ended. */
  #stopTimeout: NodeJS.Timeout | undefined;

  constructor(taskId: string, store: TaskStore, startAgent: StartAgent) {
    this.#taskId = taskId;
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Sends the conversation so far, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    const messages = [...this.#store.getMessages(this.#taskId)];
    subscriber({ type: 'history', taskId: this.#taskId, messages, isRunning: this.#isRunning });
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
      logger.error({ err, taskId: this.#taskId }, 'agent did not start');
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
      logger.warn({ taskId: this.#taskId }, 'agent did not stop in time');
      agent.close();
    }, STOP_TIMEOUT_MS);
    agent.stop().catch((err: unknown) => {
      logger.warn({ err, taskId: this.#taskId }, 'agent refused to stop');
    });
  }

  /** Ends the agent, mid-turn if need be, and tells whoever still has the task open. */
  close(): void {
    this.#isClosed = true;
    clearTimeout(this.#stopTimeout);
    this.#agent?.close();
    this.#broadcast({ type: 'error', taskId: this.#taskId, message: 'This task was closed' });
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
        logger.error({ err, taskId: this.#taskId }, 'agent failed');
      }
    }
    if (!this.#isClosed) {
      this.#handleAgentEnd();
    }
  }

  #handleAgentEnd(): void {
    this.#agent = undefined;
    this.#draft = undefined;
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
      case 'text_start':
        this.#isRunning = true;
        // With a draft still open the model has started over, and its new words take the place of the old.
        this.#draft = { text: '', messageId: this.#draft?.messageId };
        break;
      case 'text_delta':
        this.#extendDraft(event.delta);
        break;
      case 'text':
        this.#isRunning = true;
        this.#finishDraft(event.text);
        break;
      case 'tool_start': {
        this.#isRunning = true;
        this.#draft = undefined;
        const { toolName, toolInput } = event;
        this.#runningTools.set(event.toolUseId, this.#add({ role: 'tool_use', toolName, toolInput, status: 'running', output: null }));
        break;
      }
      case 'tool_end':
        this.#endTool(event.toolUseId, event.status, event.output);
        break;
      case 'turn_end':
        this.#sdkSessionId = event.sessionId;
        this.#draft = undefined;
        this.#endTurn(event.error);
        break;
    }
    this.#settleStop();
  }

  #extendDraft(delta: string): void {
    if (!this.#draft) {
      return;
    }
    const hadText = this.#draft.text.trim() !== '';
    this.#draft.text += delta;
    const { messageId, text } = this.#draft;
    if (text.trim() === '') {
      return;
    }
    if (messageId === undefined) {
      this.#draft.messageId = this.#add({ role: 'assistant', content: text });
    } else if (hadText) {
      this.#store.setText(this.#taskId, messageId, text);
      this.#broadcast({ type: 'text_delta', taskId: this.#taskId, messageId, delta });
    } else {
      this.#broadcastUpdate(this.#store.setText(this.#taskId, messageId, text));
    }
  }

  #finishDraft(text: string): void {
    const messageId = this.#draft?.messageId;
    this.#draft = undefined;
    if (messageId === undefined) {
      this.#add({ role: 'assistant', content: text });
    } else {
      this.#broadcastUpdate(this.#store.setText(this.#taskId, messageId, text));
    }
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
    this.#broadcastUpdate(this.#store.endToolUse(this.#taskId, messageId, end));
  }

  #endTurn(error: string | null): void {
    this.#isRunning = false;
    this.#broadcast({ type: 'result', taskId: this.#taskId, error });
  }

  #settleStop(): void {
    if (!this.#isRunning && this.#runningTools.size === 0) {
      clearTimeout(this.#stopTimeout);
      this.#stopTimeout = undefined;
    }
  }

  /** Stores a message, tells everyone, and returns its id. */
  #add(message: NewTaskMessage): string {
    const added = this.#store.addMessage(this.#taskId, message);
    this.#broadcast({ type: 'message', taskId: this.#taskId, message: added });
    return added.id;
  }

  #broadcastUpdate(message: TaskMessage | undefined): void {
    if (message) {
      this.#broadcast({ type: 'message_updated', taskId: this.#taskId, message });
    }
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
