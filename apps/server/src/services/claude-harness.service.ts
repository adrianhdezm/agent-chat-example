import { type Options, type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type ClaudeResumeData, claudeResumeDataSchema, createHarnessEventReader } from '../helpers/claude-message.helper.ts';
import { type ClaudeHarnessOptions, claudeOptionsIn } from '../helpers/claude-options.helper.ts';
import type { Harness, HarnessEvent, HarnessSession, ResumeState } from '../models/harness.model.ts';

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
    const read = createHarnessEventReader(resumed);
    for await (const message of started) {
      yield* read(message);
    }
  }

  return {
    events: run(),
    prompt(content) {
      prompts.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
    },
    // Only a turn under way: the SDK drops an interrupt that comes before its turn's `init`, so the harness machine holds one back.
    async interrupt() {
      await running?.interrupt();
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
export class ClaudeHarnessService implements Harness {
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
