import { type Query, type QueryOptions, query } from '@cortex/codex-agent';

import { AsyncQueue } from '../../../platform/lib/async-queue.ts';
import { logger } from '../../../platform/logger.ts';
import type { HarnessEvent, HarnessSession, ResumeState } from '../../harness.interface.ts';
import { codexPromptOf } from './codex-prompt.ts';
import { CodexEventReader, type CodexResumeData, codexResumeDataSchema } from './codex-reader.ts';

/** What a session is started with, besides its options: what it continues, and the skills a message can call. */
export interface CodexSessionStart {
  readonly resumeFrom?: ResumeState | undefined;
  readonly rewindTo?: ResumeState | undefined;
  readonly skillNames?: readonly string[] | undefined;
}

/**
 * A session with Codex, which starts once its events are read: what it does as the thread shows it, and its messages. One that is to
 * go back to an earlier time of the thread it continues runs a fork of that thread, which ends with the turn that was its last then.
 */
export class CodexSession implements HarnessSession {
  readonly events: AsyncIterable<HarnessEvent>;
  readonly #resumed: CodexResumeData | undefined;
  /** Whether nothing says which turn to go back to: the session then starts without what was said. */
  readonly #isLost: boolean;
  /** Messages wait in the query while a turn is under way. */
  readonly #prompts = new AsyncQueue<string>();
  readonly #running: Query;
  /** The names of the skills of its agent, which a message can call. */
  readonly #skillNames: readonly string[];

  constructor(options: QueryOptions, { resumeFrom, rewindTo, skillNames = [] }: CodexSessionStart) {
    this.#skillNames = skillNames;
    const saved = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
    const before = codexResumeDataSchema.safeParse(rewindTo?.data).data;
    const resumeSessionAt = saved && before?.lastTurnId;
    this.#isLost = saved !== undefined && rewindTo !== undefined && resumeSessionAt === undefined;
    // A fork has the tokens the thread had at the turn it ends with: Codex goes on counting from there.
    const rewound = saved && before && resumeSessionAt !== undefined ? { ...before, threadId: saved.threadId } : undefined;
    this.#resumed = this.#isLost ? undefined : (rewound ?? saved);
    this.#running = query({ prompt: this.#prompts, options: { ...options, resume: this.#resumed?.threadId, resumeSessionAt } });
    this.events = this.#run();
  }

  prompt(content: string): void {
    this.#prompts.push(codexPromptOf(content, this.#skillNames));
  }

  async interrupt(): Promise<void> {
    const { commandErrors } = await this.#running.interrupt();
    for (const err of commandErrors) {
      logger.warn({ err }, 'codex command did not stop');
    }
  }

  close(): Promise<void> {
    this.#prompts.close();
    // The session ends at once, as Claude's does; this settles once Codex's process has ended.
    return this.#running.close();
  }

  async *#run(): AsyncGenerator<HarnessEvent, void> {
    if (this.#isLost) {
      yield { type: 'session_reset' };
    }
    const reader = new CodexEventReader(this.#resumed);
    for await (const event of this.#running) {
      // Such as a sandbox it runs without what it needs, which would otherwise go unsaid.
      if (event.method === 'configWarning') {
        logger.warn({ summary: event.params.summary, details: event.params.details }, 'codex config warning');
      }
      yield* reader.read(event);
    }
  }
}
