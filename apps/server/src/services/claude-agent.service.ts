import { type Options, type Query, type SDKUserMessage, getSessionInfo, query } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { createAgentEventReader } from '../helpers/claude-message.helper.ts';
import type { AgentEvent, AgentHarness, ResumeState } from '../models/agent.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';

const MODEL = 'claude-opus-5-5';

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

/** What a Claude session leaves to continue it: the SDK's own id for it. */
const resumeDataSchema = z.object({ sessionId: z.uuid() });

/** Where a session runs and what it can do: the same for every thread, and for a session that continues another. */
function optionsIn(cwd: string): Options {
  return {
    cwd,
    model: MODEL,
    maxTurns: 100,
    // Replies are shown as they are written.
    includePartialMessages: true,
    systemPrompt: AGENT_INSTRUCTIONS,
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
 * The SDK's id of the session to continue, when it still has its transcript. Asked first, as resuming one it does not have fails
 * the turn, and the message with it.
 */
async function findSession(resumeFrom: ResumeState | undefined, cwd: string): Promise<string | undefined> {
  const parsed = resumeDataSchema.safeParse(resumeFrom?.data);
  if (!parsed.success) {
    return undefined;
  }
  const { sessionId } = parsed.data;
  const info = await getSessionInfo(sessionId, { dir: cwd });
  return info ? sessionId : undefined;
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
    start({ resumeFrom }) {
      // Messages wait here while the session is looked up, then go to the SDK.
      const input = new AsyncQueue<SDKUserMessage>();
      let messages: Query | undefined;
      let isClosed = false;

      async function* run(): AsyncGenerator<AgentEvent, void> {
        const resume = resumeFrom && (await findSession(resumeFrom, cwd));
        if (resumeFrom && !resume) {
          yield { type: 'session_reset' };
        }
        if (isClosed) {
          return;
        }
        const running = query({ prompt: input, options: { ...optionsIn(cwd), resume } });
        messages = running;
        const read = createAgentEventReader();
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
