import { type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type ClaudeResumeData, claudeResumeDataSchema, createAgentEventReader } from '../helpers/claude-message.helper.ts';
import { type ClaudeHarnessOptions, claudeOptionsIn } from '../helpers/claude-options.helper.ts';
import type { AgentEvent, AgentHarness, ResumeState } from '../models/agent.model.ts';

/**
 * The session to continue, when the SDK still has its transcript. Asked first, as resuming one it does not have fails the turn, and
 * the message with it.
 */
async function findSession(resumeFrom: ResumeState | undefined, cwd: string): Promise<ClaudeResumeData | undefined> {
  const { data: resumed } = claudeResumeDataSchema.safeParse(resumeFrom?.data);
  const info = resumed && (await getSessionInfo(resumed.sessionId, { dir: cwd }));
  return info ? resumed : undefined;
}

/**
 * Stops the turns of a session. The SDK drops an interrupt that comes before the turn of its message has begun, and the turn goes on: so
 * one that comes in between waits for it.
 */
class TurnStopper {
  #isUnderWay = false;
  /** Whether a message was given whose turn has not begun. */
  #isExpected = false;
  #waiting: PromiseWithResolvers<void> | undefined;

  /** A message was given. During a turn, the SDK may answer it within that one. */
  expectTurn(): void {
    this.#isExpected = !this.#isUnderWay;
  }

  observe({ type }: AgentEvent, running: Query): void {
    if (type === 'turn_ended') {
      this.#isUnderWay = false;
    }
    if (type === 'turn_started') {
      this.#isUnderWay = true;
      this.#isExpected = false;
      if (this.#waiting) {
        const { resolve, reject } = this.#waiting;
        this.#waiting = undefined;
        // What comes of it is for whoever asked.
        running.interrupt().then(() => {
          resolve();
        }, reject);
      }
    }
  }

  /** Settles once the SDK has taken the interrupt. Without a turn to stop, it does nothing. */
  async stop(running: Query | undefined): Promise<void> {
    if (this.#isExpected) {
      this.#waiting ??= Promise.withResolvers();
      await this.#waiting.promise;
    } else if (this.#isUnderWay) {
      await running?.interrupt();
    }
  }

  /** Ends the wait for a turn that will not come. */
  close(): void {
    this.#isExpected = false;
    this.#waiting?.resolve();
  }
}

/**
 * Runs Claude agents, each in a folder that is the only one it can change besides the temporary ones.
 * A session that continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of
 * the app's own, rather than `~/.claude`.
 */
export function createClaudeHarness(home: string, options: ClaudeHarnessOptions): AgentHarness {
  // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
  process.env.CLAUDE_CONFIG_DIR = home;
  return {
    id: 'claude',
    start({ profile, cwd, resumeFrom }) {
      // Messages wait here while the session is looked up, then go to the SDK.
      const input = new AsyncQueue<SDKUserMessage>();
      const stopper = new TurnStopper();
      let messages: Query | undefined;
      let isClosed = false;

      async function* run(): AsyncGenerator<AgentEvent, void> {
        const resumed = resumeFrom && (await findSession(resumeFrom, cwd));
        if (resumeFrom && !resumed) {
          yield { type: 'session_reset' };
        }
        if (isClosed) {
          return;
        }
        const running = query({ prompt: input, options: { ...claudeOptionsIn(cwd, options, profile), resume: resumed?.sessionId } });
        messages = running;
        const read = createAgentEventReader(resumed);
        try {
          for await (const message of running) {
            const events = read(message);
            for (const event of events) {
              stopper.observe(event, running);
              yield event;
            }
          }
        } finally {
          stopper.close();
        }
      }

      return {
        events: run(),
        prompt(content) {
          stopper.expectTurn();
          input.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
        },
        interrupt: () => stopper.stop(messages),
        close() {
          isClosed = true;
          input.close();
          stopper.close();
          messages?.close();
        }
      };
    }
  };
}
