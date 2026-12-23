import { type Options, type Query, type SDKUserMessage, getSessionInfo, getSessionMessages, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../../../platform/lib/async-queue.ts';
import { logger } from '../../../platform/logger.ts';
import type { HarnessEvent, HarnessSession, ResumeState } from '../../harness.interface.ts';
import { BackgroundTasks } from './background-tasks.ts';
import { type ClaudeSkills, claudePromptOf } from './claude-prompt.ts';
import { ClaudeEventReader, type ClaudeResumeData, claudeResumeDataSchema } from './claude-reader.ts';

/** A session to continue: what it left, and how the SDK is asked to continue it. */
interface Continued {
  readonly data: ClaudeResumeData;
  readonly options: Pick<Options, 'resume' | 'resumeSessionAt' | 'forkSession'>;
}

/** What a session is started with, besides its options: what it continues, and the skills a message can call. */
export interface ClaudeSessionStart {
  readonly resumeFrom?: ResumeState | undefined;
  readonly rewindTo?: ResumeState | undefined;
  readonly skills?: ClaudeSkills | undefined;
}

/** A session with Claude, which starts once its events are read: what it does as the thread shows it, and its messages. */
export class ClaudeSession implements HarnessSession {
  readonly events: AsyncIterable<HarnessEvent>;
  readonly #options: Options;
  readonly #resumeFrom: ResumeState | undefined;
  readonly #rewindTo: ResumeState | undefined;
  /** Messages wait here while the session to continue is looked up, then go to the SDK. */
  readonly #prompts = new AsyncQueue<SDKUserMessage>();
  readonly #tasks = new BackgroundTasks();
  /** The skills of its agent, which a message can call; none for an agent without any. */
  readonly #skills: ClaudeSkills | undefined;
  #running: Query | undefined;
  #isClosed = false;

  constructor(options: Options, { resumeFrom, rewindTo, skills }: ClaudeSessionStart) {
    this.#options = options;
    this.#resumeFrom = resumeFrom;
    this.#rewindTo = rewindTo;
    this.#skills = skills;
    this.events = this.#run();
  }

  prompt(content: string): void {
    const { content: given, isAsWritten } = claudePromptOf(content, this.#skills);
    const message = { role: 'user' as const, content: given };
    // `client_composed` has the SDK give the model the text as it is, and run no command of its own for the `/` at its start.
    this.#prompts.push({ type: 'user', message, parent_tool_use_id: null, ...(isAsWritten ? { client_composed: true } : {}) });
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
    const continued = await this.#findSession();
    if (this.#resumeFrom && !continued) {
      yield { type: 'session_reset' };
    }
    if (this.#isClosed) {
      return;
    }
    const started = query({ prompt: this.#prompts, options: { ...this.#options, ...continued?.options } });
    this.#running = started;
    const reader = new ClaudeEventReader(continued?.data);
    for await (const message of started) {
      this.#tasks.observe(message);
      yield* reader.read(message);
    }
  }

  /**
   * The session to continue, when the SDK still has its transcript. Asked first, as resuming one it does not have fails the turn, and
   * the message with it. One that is to go back to an earlier time is continued in a fork that ends there, which the SDK gives an id
   * of its own and the ids of its messages: so it can go back again, to before. Nothing when the transcript no longer has that place.
   */
  async #findSession(): Promise<Continued | undefined> {
    const dir = this.#options.cwd;
    const { data: saved } = claudeResumeDataSchema.safeParse(this.#resumeFrom?.data);
    const info = saved && (await getSessionInfo(saved.sessionId, { dir }));
    if (!saved || !info) {
      return undefined;
    }
    if (!this.#rewindTo) {
      return { data: saved, options: { resume: saved.sessionId } };
    }
    const { data: before } = claudeResumeDataSchema.safeParse(this.#rewindTo.data);
    const messages = await getSessionMessages(saved.sessionId, { dir });
    const place = messages.find(({ uuid }) => uuid === before?.lastMessageId)?.uuid;
    if (place === undefined) {
      return undefined;
    }
    // The tokens stay those of the session as it is now: the SDK goes on counting from them in a fork too.
    const data = { ...saved, lastMessageId: place };
    return { data, options: { resume: saved.sessionId, resumeSessionAt: place, forkSession: true } };
  }
}
