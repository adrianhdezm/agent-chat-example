import { type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type ClaudeResumeData, claudeResumeDataSchema, createAgentEventReader } from '../helpers/claude-message.helper.ts';
import { claudeOptionsIn } from '../helpers/claude-options.helper.ts';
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
 * Runs Claude agents, each in a folder that is the only one it can change besides the temporary ones. `privatePaths` are kept from them.
 * A session that continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of
 * the app's own, rather than `~/.claude`.
 */
export function createClaudeHarness(home: string, privatePaths: readonly string[]): AgentHarness {
  // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
  process.env.CLAUDE_CONFIG_DIR = home;
  return {
    id: 'claude',
    start({ profile, place, resumeFrom }) {
      // Messages wait here while the session is looked up, then go to the SDK.
      const input = new AsyncQueue<SDKUserMessage>();
      let messages: Query | undefined;
      let isClosed = false;

      async function* run(): AsyncGenerator<AgentEvent, void> {
        const resumed = resumeFrom && (await findSession(resumeFrom, place.cwd));
        if (resumeFrom && !resumed) {
          yield { type: 'session_reset' };
        }
        if (isClosed) {
          return;
        }
        const running = query({ prompt: input, options: { ...claudeOptionsIn(place, privatePaths, profile), resume: resumed?.sessionId } });
        messages = running;
        const read = createAgentEventReader(resumed);
        for await (const message of running) {
          yield* read(message);
        }
      }

      return {
        events: run(),
        prompt(content) {
          input.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
        },
        async interrupt() {
          // Before the session is under way there is nothing to stop yet.
          await messages?.interrupt();
        },
        close() {
          isClosed = true;
          input.close();
          messages?.close();
        }
      };
    }
  };
}
