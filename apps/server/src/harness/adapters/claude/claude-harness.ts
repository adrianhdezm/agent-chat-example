import { type Options, type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../../../platform/lib/async-queue.ts';
import { logger } from '../../../platform/logger.ts';
import type { Harness, HarnessEvent, HarnessSession, ResumeState } from '../../harness.interface.ts';
import { BackgroundTasks } from './background-tasks.ts';
import { type ClaudeHarnessOptions, claudeOptionsIn } from './claude-options.ts';
import { type ClaudeResumeData, claudeResumeDataSchema, createClaudeEventReader } from './claude-reader.ts';

/**
 * The session to continue, when the SDK still has its transcript. Asked first, as resuming one it does not have fails the turn, and
 * the message with it.
 */
async function findSession(resumeFrom: ResumeState | undefined, cwd: string | undefined): Promise<ClaudeResumeData | undefined> {
  const { data: resumed } = claudeResumeDataSchema.safeParse(resumeFrom?.data);
  const info = resumed && (await getSessionInfo(resumed.sessionId, { dir: cwd }));
  return info ? resumed : undefined;
}

/** A session with Claude, which starts once its events are read: what it does as the thread shows it, and its messages. */
function sessionOf(options: Options, resumeFrom: ResumeState | undefined): HarnessSession {
  // Messages wait here while the session to continue is looked up, then go to the SDK.
  const prompts = new AsyncQueue<SDKUserMessage>();
  const tasks = new BackgroundTasks();
  let running: Query | undefined;
  let isClosed = false;

  async function* run(): AsyncGenerator<HarnessEvent, void> {
    const resumed = resumeFrom && (await findSession(resumeFrom, options.cwd));
    if (resumeFrom && !resumed) {
      yield { type: 'session_reset' };
    }
    if (isClosed) {
      return;
    }
    const started = query({ prompt: prompts, options: { ...options, resume: resumed?.sessionId } });
    running = started;
    const read = createClaudeEventReader(resumed);
    for await (const message of started) {
      tasks.observe(message);
      yield* read(message);
    }
  }

  /** Ends what the turn left running in the background, which an interrupt does not. */
  async function stopTasks(query: Query): Promise<void> {
    const outcomes = await Promise.allSettled(tasks.ofTurn().map((id) => query.stopTask(id)));
    for (const outcome of outcomes) {
      // Such as one that ended meanwhile.
      if (outcome.status === 'rejected') {
        logger.warn({ err: outcome.reason }, 'claude command did not stop');
      }
    }
  }

  return {
    events: run(),
    prompt(content) {
      prompts.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
    },
    // Only a turn under way: the SDK drops an interrupt that comes before its turn's `init`, so the harness machine holds one back.
    async interrupt() {
      if (!running) {
        return;
      }
      // Before the turn ends: a message that waits starts the next one at once, and these would no longer be the latest turn's.
      await stopTasks(running);
      await running.interrupt();
    },
    close() {
      isClosed = true;
      prompts.close();
      running?.close();
      // The SDK ends its process without saying when it has.
      return Promise.resolve();
    }
  };
}

/**
 * Runs Claude agents, each in a folder that is the only one it can change besides the temporary ones.
 * A session that continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of
 * the app's own, rather than `~/.claude`.
 */
export class ClaudeHarness implements Harness {
  readonly id = 'claude';
  readonly #options: ClaudeHarnessOptions;

  constructor(home: string, options: ClaudeHarnessOptions) {
    // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
    process.env.CLAUDE_CONFIG_DIR = home;
    this.#options = options;
  }

  start({ profile, cwd, resumeFrom }: Parameters<Harness['start']>[0]): HarnessSession {
    return sessionOf(claudeOptionsIn(cwd, this.#options, profile), resumeFrom);
  }
}
