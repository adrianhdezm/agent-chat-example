import { type QueryOptions, hasCredentials, query } from '@cortex/codex-agent';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { codexResumeDataSchema, createCodexEventReader } from '../helpers/codex-event.helper.ts';
import { type CodexHarnessOptions, codexOptionsIn } from '../helpers/codex-options.helper.ts';
import { logger } from '../logger.ts';
import type { Harness, HarnessEvent, HarnessSession, ResumeState } from '../models/harness.model.ts';

/** A session with Codex, which starts once its events are read: what it does as the thread shows it, and its messages. */
function sessionOf(options: QueryOptions, resumeFrom: ResumeState | undefined): HarnessSession {
  const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
  // Messages wait in the query while a turn is under way.
  const prompts = new AsyncQueue<string>();
  const running = query({ prompt: prompts, options: { ...options, resume: resumed?.threadId } });

  async function* run(): AsyncGenerator<HarnessEvent, void> {
    const read = createCodexEventReader(resumed);
    for await (const event of running) {
      // Such as a sandbox it runs without what it needs, which would otherwise go unsaid.
      if (event.method === 'configWarning') {
        logger.warn({ summary: event.params.summary, details: event.params.details }, 'codex config warning');
      }
      yield* read(event);
    }
  }

  return {
    events: run(),
    prompt(content) {
      prompts.push(content);
    },
    async interrupt() {
      const { commandErrors } = await running.interrupt();
      for (const err of commandErrors) {
        logger.warn({ err }, 'codex command did not stop');
      }
    },
    close() {
      prompts.close();
      // The session ends at once, as Claude's does; this settles once Codex's process has ended.
      return running.close();
    }
  };
}

/**
 * Runs Codex agents, each in a folder of its own and in Codex's own sandbox, through `@cortex/codex-agent`: one app server for each
 * session. A session is a Codex thread, and continues one by its id: Codex keeps what was said in `home`, under `sessions/`. It must
 * exist, and is a folder of the app's own rather than `~/.codex`: that keeps the machine's own Codex settings, MCP servers, hooks and
 * AGENTS.md out of the threads.
 */
export class CodexHarnessService implements Harness {
  /** Whether Codex can log in from `home`: with the key or gateway given, or with what `codex login` keeps there. */
  static readonly hasCredentials = hasCredentials;

  readonly id = 'codex';
  readonly #home: string;
  readonly #options: CodexHarnessOptions;

  constructor(home: string, options: CodexHarnessOptions = {}) {
    this.#home = home;
    this.#options = options;
  }

  start({ profile, cwd, resumeFrom }: Parameters<Harness['start']>[0]): HarnessSession {
    return sessionOf(codexOptionsIn(cwd, { home: this.#home, ...this.#options }, profile), resumeFrom);
  }
}
