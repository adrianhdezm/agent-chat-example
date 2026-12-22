import { type Options, type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../../../platform/lib/async-queue.ts';
import { logger } from '../../../platform/logger.ts';
import type { HarnessEvent, HarnessSession, ResumeState } from '../../harness.interface.ts';
import { BackgroundTasks } from './background-tasks.ts';
import { ClaudeEventReader, claudeResumeDataSchema } from './claude-reader.ts';

/** A session with Claude, which starts once its events are read: what it does as the thread shows it, and its messages. */
export class ClaudeSession implements HarnessSession {
  readonly events: AsyncIterable<HarnessEvent>;
  readonly #options: Options;
  readonly #resumeFrom: ResumeState | undefined;
  /** Messages wait here while the session to continue is looked up, then go to the SDK. */
  readonly #prompts = new AsyncQueue<SDKUserMessage>();
  readonly #tasks = new BackgroundTasks();
  #running: Query | undefined;
  #isClosed = false;

  constructor(options: Options, resumeFrom: ResumeState | undefined) {
    this.#options = options;
    this.#resumeFrom = resumeFrom;
    this.events = this.#run();
  }

  prompt(content: string): void {
    this.#prompts.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
  }

  /** Only a turn under way: the SDK drops an interrupt that comes before its turn's `init`, so the harness machine holds one back. */
  async interrupt(): Promise<void> {
    const running = this.#running;
    if (!running) {
      return;
    }
    // What the turn left running in the background goes first, which an interrupt does not end. It is before the turn ends: a
    // message that waits starts the next one at once, and these would no longer be the latest turn's.
    const stopping = this.#tasks.ofTurn().map((id) => running.stopTask(id));
    const outcomes = await Promise.allSettled(stopping);
    for (const outcome of outcomes) {
      // Such as one that ended meanwhile.
      if (outcome.status === 'rejected') {
        logger.warn({ err: outcome.reason }, 'claude command did not stop');
      }
    }
    await running.interrupt();
  }

  close(): Promise<void> {
    this.#isClosed = true;
    this.#prompts.close();
    this.#running?.close();
    // The SDK ends its process without saying when it has.
    return Promise.resolve();
  }

  async *#run(): AsyncGenerator<HarnessEvent, void> {
    // The session to continue, when the SDK still has its transcript. Asked first, as resuming one it does not have fails the turn,
    // and the message with it.
    const { data: saved } = claudeResumeDataSchema.safeParse(this.#resumeFrom?.data);
    const info = saved && (await getSessionInfo(saved.sessionId, { dir: this.#options.cwd }));
    const resumed = info ? saved : undefined;
    if (this.#resumeFrom && !resumed) {
      yield { type: 'session_reset' };
    }
    if (this.#isClosed) {
      return;
    }
    const started = query({ prompt: this.#prompts, options: { ...this.#options, resume: resumed?.sessionId } });
    this.#running = started;
    const reader = new ClaudeEventReader(resumed);
    for await (const message of started) {
      this.#tasks.observe(message);
      yield* reader.read(message);
    }
  }
}
