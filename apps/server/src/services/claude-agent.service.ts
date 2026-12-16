import { type Query, type SDKUserMessage, query } from '@anthropic-ai/claude-agent-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { createAgentEventReader } from '../helpers/claude-message.helper.ts';
import type { AgentEvent, StartAgent } from '../models/agent.model.ts';

const MODEL = 'claude-opus-5-5';

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

const SYSTEM_PROMPT = `You are a helpful AI assistant. You can help users with a wide variety of tasks including:
- Answering questions
- Writing and editing text
- Coding and debugging
- Analysis and research
- Creative tasks

Be concise but thorough in your responses.`;

async function* readEvents(messages: Query): AsyncGenerator<AgentEvent, void> {
  const read = createAgentEventReader();
  for await (const message of messages) {
    yield* read(message);
  }
}

/** Starts Claude agents that work in `cwd`. It is where they start, not a sandbox: Bash reaches the whole machine. */
export function createClaudeAgentStarter(cwd: string): StartAgent {
  return () => {
    const input = new AsyncQueue<SDKUserMessage>();
    const messages = query({
      prompt: input,
      options: {
        cwd,
        model: MODEL,
        maxTurns: 100,
        // Replies are shown as they are written.
        includePartialMessages: true,
        systemPrompt: SYSTEM_PROMPT,
        // `tools` is what the agent has, `allowedTools` what runs unasked; `dontAsk` refuses the rest, as nobody can answer.
        tools: TOOLS,
        allowedTools: TOOLS,
        permissionMode: 'dontAsk',
        // Keeps the machine's own Claude Code settings, hooks and CLAUDE.md files out of the thread.
        settingSources: [],
        // Keeps out the connectors of the Claude account too, which the sources do not cover: tens of thousands of tokens in every
        // thread, for tools that `dontAsk` refuses.
        strictMcpConfig: true
      }
    });

    return {
      events: readEvents(messages),
      send(content) {
        input.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
      },
      async interrupt() {
        await messages.interrupt();
      },
      close() {
        input.close();
        messages.close();
      }
    };
  };
}
