import { query } from '@anthropic-ai/claude-agent-sdk';
import type { Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

import type { AgentEvent, StartAgent } from '../models/agent.model.ts';
import { AgentEventReader } from './agent-event-reader.ts';
import { MessageQueue } from './message-queue.ts';

const MODEL = 'claude-opus-5-5';

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

const SYSTEM_PROMPT = `You are a helpful AI assistant. You can help users with a wide variety of tasks including:
- Answering questions
- Writing and editing text
- Coding and debugging
- Analysis and research
- Creative tasks

Be concise but thorough in your responses. Your replies are rendered as GitHub-flavored Markdown.`;

async function* readEvents(messages: Query, reader: AgentEventReader): AsyncGenerator<AgentEvent, void> {
  for await (const message of messages) {
    yield* reader.read(message);
  }
}

/** Starts Claude agents that work in `cwd`. It is where they start, not a sandbox: Bash reaches the whole machine. */
export function createClaudeAgentStarter(cwd: string): StartAgent {
  return ({ resume }) => {
    const input = new MessageQueue<SDKUserMessage>();
    const messages = query({
      prompt: input,
      options: {
        cwd,
        model: MODEL,
        maxTurns: 100,
        systemPrompt: SYSTEM_PROMPT,
        includePartialMessages: true,
        // `tools` is what the agent has, `allowedTools` what runs unasked; `dontAsk` refuses the rest, as nobody can answer.
        tools: TOOLS,
        allowedTools: TOOLS,
        permissionMode: 'dontAsk',
        // Keeps the machine's own Claude Code settings, hooks and CLAUDE.md files out of the conversation.
        settingSources: [],
        ...(resume === undefined ? {} : { resume })
      }
    });

    const reader = new AgentEventReader();

    return {
      events: readEvents(messages, reader),
      send(content) {
        input.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
      },
      async stop() {
        // An interrupt ends the turn and its foreground command, but leaves background commands running.
        await Promise.all([messages.interrupt(), ...reader.backgroundTaskIds().map((taskId) => messages.stopTask(taskId))]);
      },
      close() {
        input.close();
        messages.close();
      }
    };
  };
}
