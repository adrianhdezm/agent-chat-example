import { type Options, type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type ClaudeResumeData, claudeResumeDataSchema, createAgentEventReader } from '../helpers/claude-message.helper.ts';
import type { AgentEvent, AgentHarness, AgentProfile, ResumeState } from '../models/agent.model.ts';

/** For an agent that names none. */
const MODEL = 'claude-opus-5-5';

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

/** Where a session runs and what it can do: the same for a session that continues another. */
function optionsIn(cwd: string, { model, instructions }: AgentProfile): Options {
  return {
    cwd,
    model: model ?? MODEL,
    maxTurns: 100,
    // Replies are shown as they are written.
    includePartialMessages: true,
    systemPrompt: instructions,
    // `tools` is what the agent has, `allowedTools` what runs unasked; `dontAsk` refuses the rest, as nobody can answer.
    tools: TOOLS,
    allowedTools: TOOLS,
    permissionMode: 'dontAsk',
    // Keeps the machine's own Claude Code settings, hooks and CLAUDE.md files out of the thread.
    settingSources: [],
    // Keeps out the connectors of the Claude account too, which the sources do not cover: tens of thousands of tokens in every
    // thread, for tools that `dontAsk` refuses.
    strictMcpConfig: true
  };
}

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
 * Runs Claude agents that work in `cwd`. It is where they start, not a sandbox: Bash reaches the whole machine. A session that
 * continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of the app's own,
 * rather than `~/.claude`.
 */
export function createClaudeHarness(cwd: string, home: string): AgentHarness {
  // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
  process.env.CLAUDE_CONFIG_DIR = home;
  return {
    id: 'claude',
    start({ profile, resumeFrom }) {
      // Messages wait here while the session is looked up, then go to the SDK.
      const input = new AsyncQueue<SDKUserMessage>();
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
        const running = query({ prompt: input, options: { ...optionsIn(cwd, profile), resume: resumed?.sessionId } });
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
