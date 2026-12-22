import { type Query, type QueryOptions, query } from '@cortex/codex-agent';

import { AsyncQueue } from '../../../platform/lib/async-queue.ts';
import { logger } from '../../../platform/logger.ts';
import type { HarnessEvent, HarnessSession, ResumeState } from '../../harness.interface.ts';
import { CodexEventReader, type CodexResumeData, codexResumeDataSchema } from './codex-reader.ts';

/** A session with Codex, which starts once its events are read: what it does as the thread shows it, and its messages. */
export class CodexSession implements HarnessSession {
  readonly events: AsyncIterable<HarnessEvent>;
  readonly #resumed: CodexResumeData | undefined;
  /** Messages wait in the query while a turn is under way. */
  readonly #prompts = new AsyncQueue<string>();
  readonly #running: Query;

  constructor(options: QueryOptions, resumeFrom: ResumeState | undefined) {
    this.#resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
    this.#running = query({ prompt: this.#prompts, options: { ...options, resume: this.#resumed?.threadId } });
    this.events = this.#run();
  }

  prompt(content: string): void {
    this.#prompts.push(content);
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
