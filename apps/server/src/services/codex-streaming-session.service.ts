import { z } from 'zod';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import type { CodexResumeData } from '../helpers/codex-event.helper.ts';
import { createCodexNotificationReader } from '../helpers/codex-notification.helper.ts';
import { NO_TOKENS } from '../helpers/token-usage.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentSession } from '../models/agent.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';
import type { CodexAppServer } from './codex-app-server.service.ts';

/** What Codex says of a thread to resume that it no longer has. */
const LOST_THREAD = 'no rollout found for thread id';

const openedThreadSchema = z.object({ thread: z.object({ id: z.string() }) });
const terminalsSchema = z.object({ data: z.array(z.object({ itemId: z.string(), processId: z.string() })) });
const startedTurnSchema = z.object({ turn: z.object({ id: z.string() }) });

/** The `codex app-server` that sessions share, which runs while there are any. */
export interface CodexServerPool {
  /** The running server, or a new one when there is none, as after it died. */
  readonly connect: () => Promise<CodexAppServer>;
  readonly leave: () => void;
}

/** Continues the thread, or starts one when there is none to continue or Codex no longer has it. */
async function openThread(server: CodexAppServer, cwd: string, threadId: string | undefined): Promise<string> {
  const options = { cwd, sandbox: 'workspace-write', approvalPolicy: 'never', developerInstructions: AGENT_INSTRUCTIONS };
  if (threadId !== undefined) {
    try {
      const resumed = await server.request('thread/resume', { ...options, threadId, excludeTurns: true });
      return openedThreadSchema.parse(resumed).thread.id;
    } catch (err) {
      if (!(err instanceof Error && err.message.includes(LOST_THREAD))) {
        throw err;
      }
    }
  }
  const started = await server.request('thread/start', options);
  return openedThreadSchema.parse(started).thread.id;
}

/** Has the thread answer a message; the id of the turn that does, which begins a moment later. */
async function startTurn(server: CodexAppServer, threadId: string | undefined, content: string): Promise<string> {
  const input = [{ type: 'text', text: content, text_elements: [] }];
  const started = await server.request('turn/start', { threadId, input });
  return startedTurnSchema.parse(started).turn.id;
}

/** What the server says from now on, until it ends. */
function follow(server: CodexAppServer): { readonly notifications: AsyncQueue<unknown>; readonly unsubscribe: () => void } {
  const notifications = new AsyncQueue<unknown>();
  const unsubscribe = server.subscribe({
    onNotification: (notification) => {
      notifications.push(notification);
    },
    onExit: () => {
      notifications.close();
    }
  });
  return { notifications, unsubscribe };
}

/** A Codex thread on a shared `codex app-server`, which it opens with its first message. */
export class CodexStreamingSession implements AgentSession {
  readonly events: AsyncIterable<AgentEvent>;
  readonly #pool: CodexServerPool;
  readonly #cwd: string;
  readonly #reader: ReturnType<typeof createCodexNotificationReader>;
  readonly #prompts = new AsyncQueue<string>();
  #threadId: string | undefined;
  /** The server that has the thread open; a new one has to open it again. */
  #server: CodexAppServer | undefined;
  /** The turn Codex is on, once it has begun. */
  #turnId: string | undefined;
  /** The tools of the turn, by the ids of their items. */
  readonly #turnTools = new Set<string>();
  #isStopping = false;

  constructor(pool: CodexServerPool, cwd: string, resumed: CodexResumeData | undefined) {
    this.#pool = pool;
    this.#cwd = cwd;
    this.#reader = createCodexNotificationReader(resumed);
    this.#threadId = resumed?.threadId;
    this.events = this.#run();
  }

  /** Codex could take one during a turn, with `turn/steer`; the live thread keeps it until the turn before has ended. */
  prompt(content: string): void {
    this.#isStopping = false;
    this.#prompts.push(content);
  }

  async interrupt(): Promise<void> {
    this.#isStopping = true;
    const turnId = this.#turnId;
    const server = this.#server;
    if (turnId === undefined || server === undefined) {
      return;
    }
    const tools = new Set(this.#turnTools);
    try {
      await server.request('turn/interrupt', { threadId: this.#threadId, turnId });
      await this.#endCommands(server, tools);
    } catch (err) {
      // It may have ended by itself meanwhile.
      if (this.#turnId === turnId) {
        throw err;
      }
    }
  }

  close(): void {
    this.#prompts.close();
    this.#leaveThread()
      .catch((err: unknown) => {
        logger.warn({ err }, 'codex thread was not closed');
      })
      .finally(this.#pool.leave);
  }

  /** Ends the turn and every command of the thread, which would go on as long as the server runs other threads. */
  async #leaveThread(): Promise<void> {
    await this.interrupt();
    const thread = { threadId: this.#threadId };
    await this.#server?.request('thread/backgroundTerminals/clean', thread);
    await this.#server?.request('thread/unsubscribe', thread);
  }

  /** Ends the commands the tools run: Codex only stops waiting for them. Those of turns before, such as a dev server, go on. */
  async #endCommands(server: CodexAppServer, tools: ReadonlySet<string>): Promise<void> {
    const listed = await server.request('thread/backgroundTerminals/list', { threadId: this.#threadId });
    const commands = terminalsSchema.parse(listed).data.filter(({ itemId }) => tools.has(itemId));
    const ends = commands.map(({ processId }) =>
      server.request('thread/backgroundTerminals/terminate', { threadId: this.#threadId, processId })
    );
    await Promise.all(ends);
  }

  async *#run(): AsyncGenerator<AgentEvent, void> {
    for await (const content of this.#prompts) {
      const startedAt = Date.now();
      let hasEnded = false;
      this.#turnTools.clear();
      try {
        const turn = this.#runTurn(content);
        for await (const event of turn) {
          if (event.type === 'tool_started') {
            this.#turnTools.add(event.toolUseId);
          }
          hasEnded ||= event.type === 'turn_ended';
          yield event;
        }
      } catch (err) {
        logger.warn({ err }, 'codex turn failed');
      }
      // Its server died, or it never started.
      if (!hasEnded) {
        const outcome = this.#isStopping ? 'stopped' : 'failed';
        yield { type: 'turn_ended', turn: { outcome, durationMs: Date.now() - startedAt, ...NO_TOKENS } };
      }
    }
  }

  async *#runTurn(content: string): AsyncGenerator<AgentEvent, void> {
    const server = await this.#pool.connect();
    if (server !== this.#server) {
      this.#threadId = await openThread(server, this.#cwd, this.#threadId);
      this.#server = server;
      yield* this.#reader.opened(this.#threadId);
    }
    const { notifications, unsubscribe } = follow(server);
    try {
      const turnId = await startTurn(server, this.#threadId, content);
      for await (const notification of notifications) {
        const events = this.#reader.read(notification);
        if (events.some(({ type }) => type === 'turn_started')) {
          // Only now can it be interrupted, as was perhaps asked already.
          this.#turnId = turnId;
          if (this.#isStopping) {
            await this.interrupt();
          }
        }
        yield* events;
        if (events.some(({ type }) => type === 'turn_ended')) {
          return;
        }
      }
    } finally {
      this.#turnId = undefined;
      unsubscribe();
    }
  }
}
