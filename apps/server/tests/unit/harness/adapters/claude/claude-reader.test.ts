import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';

import {
  ClaudeEventReader,
  type ClaudeResumeData,
  claudeResumeDataSchema
} from '../../../../../src/harness/adapters/claude/claude-reader.ts';
import type { HarnessEvent } from '../../../../../src/harness/harness.interface.ts';

/** Reads messages with only the fields the helper uses, in order, with one reader; the SDK's carry many more. */
function read(...messages: Record<string, unknown>[]): HarnessEvent[] {
  return readFrom(undefined, ...messages);
}

/** Reads the messages of a session that continues another. */
function readFrom(resumed: ClaudeResumeData | undefined, ...messages: Record<string, unknown>[]): HarnessEvent[] {
  const reader = new ClaudeEventReader(resumed);
  return messages.flatMap((message) => reader.read(message as unknown as SDKMessage));
}

const noTokens = { inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 };

function result(fields: Record<string, unknown>): Record<string, unknown> {
  return { type: 'result', subtype: 'success', is_error: false, duration_ms: 1200, modelUsage: {}, ...fields };
}

function usage(inputTokens: number, cacheReadInputTokens: number, cacheCreationInputTokens: number, outputTokens: number) {
  return { inputTokens, cacheReadInputTokens, cacheCreationInputTokens, outputTokens };
}

describe('claude-reader', () => {
  it('keeps text and tool calls in order and drops thinking and blank text', () => {
    // Arrange
    const content = [
      { type: 'thinking', thinking: 'hm' },
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
      { type: 'text', text: '\n' }
    ];

    // Act
    const events = read({ type: 'assistant', message: { content } });

    // Assert
    expect(events).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_started', toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } }
    ]);
  });

  it('names a tool by its common name, one of an MCP server for that, and any other by Claude’s own', () => {
    const content = [
      { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a.ts' } },
      { type: 'tool_use', id: 't2', name: 'WebFetch', input: { url: 'https://example.com' } },
      { type: 'tool_use', id: 't3', name: 'mcp__git-hub__find__all', input: {} }
    ];

    const events = read({ type: 'assistant', message: { content } });

    expect(events).toMatchObject([
      { toolName: 'read', nativeToolName: 'Read' },
      { toolName: 'WebFetch', nativeToolName: 'WebFetch' },
      { toolName: 'git-hub: find__all', nativeToolName: 'mcp__git-hub__find__all' }
    ]);
  });

  it('reads the pieces of the reply being written, and not those of a subagent or of a tool call', () => {
    const delta = (delta: Record<string, unknown>, parent: string | null = null) => ({
      type: 'stream_event',
      parent_tool_use_id: parent,
      event: { type: 'content_block_delta', index: 0, delta }
    });

    const events = read(
      delta({ type: 'text_delta', text: 'Look' }),
      delta({ type: 'input_json_delta', partial_json: '{"com' }),
      delta({ type: 'text_delta', text: 'ing' }, 't1'),
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_stop' } }
    );

    expect(events).toEqual([{ type: 'text_delta', text: 'Look' }]);
  });

  it('reads which tool calls finished, and which failed', () => {
    const content = [
      { type: 'tool_result', tool_use_id: 't1', content: 'a.txt' },
      { type: 'tool_result', tool_use_id: 't2', content: 'No such file', is_error: true }
    ];

    const events = read({ type: 'user', message: { role: 'user', content } }, { type: 'user', message: { role: 'user', content: 'hi' } });

    expect(events).toEqual([
      { type: 'tool_finished', toolUseId: 't1', isError: false },
      { type: 'tool_finished', toolUseId: 't2', isError: true }
    ]);
  });

  it('says where the session is when a turn ends: the last message of its own, and none of a subagent', () => {
    const ids = ['0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a61', '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a62', '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a63'];
    const said = (uuid: string | undefined, parent: string | null = null) => ({
      type: 'assistant',
      uuid,
      parent_tool_use_id: parent,
      message: { content: [] }
    });
    const toolResult = { type: 'user', uuid: ids[1], parent_tool_use_id: null, message: { role: 'user', content: [] } };

    const events = read(
      { type: 'system', subtype: 'init', session_id: 's1' },
      said(ids[0]),
      result({}),
      said(ids[0]),
      toolResult,
      said(ids[2], 't1'),
      result({})
    );

    const places = events.flatMap((event) => (event.type === 'session_resumable' ? [event.state.data] : []));
    expect(places).toEqual([
      { sessionId: 's1', tokensSoFar: noTokens },
      { sessionId: 's1', tokensSoFar: noTokens, lastMessageId: ids[0] },
      { sessionId: 's1', tokensSoFar: noTokens, lastMessageId: ids[1] }
    ]);
  });

  it('is where the session it continues was, until it says something itself', () => {
    const lastMessageId = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a61';

    const events = readFrom(
      { sessionId: '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11', tokensSoFar: noTokens, lastMessageId },
      { type: 'system', subtype: 'init', session_id: 'a-fork-of-it' }
    );

    expect(events[0]).toMatchObject({ type: 'session_resumable', state: { data: { sessionId: 'a-fork-of-it', lastMessageId } } });
  });

  it.each([
    ['success', 'completed', 'completed'],
    ['error_max_turns', 'max_turns', 'failed'],
    ['error_during_execution', undefined, 'failed'],
    ['error_during_execution', 'aborted_streaming', 'stopped'],
    ['error_during_execution', 'aborted_tools', 'stopped']
  ])('reads a turn that ended with %s, because of %s, as %s', (subtype, reason, outcome) => {
    expect(read(result({ subtype, terminal_reason: reason }))).toMatchObject([{ type: 'turn_ended', turn: { outcome } }]);
  });

  it('gives each turn its own tokens from the running totals of every model, and starts again when they do', () => {
    const events = read(
      result({ modelUsage: { opus: usage(2, 5000, 600, 100), haiku: usage(1000, 0, 0, 20) } }),
      result({ modelUsage: { opus: usage(4, 10_000, 700, 150), haiku: usage(1000, 0, 0, 20) } }),
      result({ modelUsage: { opus: usage(2, 0, 10, 5) } }),
      result({ modelUsage: { opus: usage(2, 40, 10, 5) } }),
      // Only the cached total is below the last one.
      result({ modelUsage: { opus: usage(90, 0, 10, 9) } })
    );

    expect(events).toMatchObject([
      { turn: { inputTokens: 6602, cachedInputTokens: 5000, cacheWriteInputTokens: 600, outputTokens: 120 } },
      { turn: { inputTokens: 5102, cachedInputTokens: 5000, cacheWriteInputTokens: 100, outputTokens: 50 } },
      { turn: { inputTokens: 12, cachedInputTokens: 0, cacheWriteInputTokens: 10, outputTokens: 5 } },
      { turn: { inputTokens: 40, cachedInputTokens: 40, cacheWriteInputTokens: 0, outputTokens: 0 } },
      { turn: { inputTokens: 100, cachedInputTokens: 0, cacheWriteInputTokens: 10, outputTokens: 9 } }
    ]);
  });

  it('gives a turn of a continued session its own tokens, and the new total to continue from', () => {
    const sessionId = crypto.randomUUID();
    const tokensSoFar = { inputTokens: 6602, cachedInputTokens: 5000, cacheWriteInputTokens: 600, outputTokens: 120 };

    const events = readFrom(
      { sessionId, tokensSoFar },
      { type: 'system', subtype: 'init', session_id: sessionId },
      result({ modelUsage: { opus: usage(4, 10_000, 700, 150) } })
    );

    expect(events).toEqual([
      { type: 'turn_started' },
      {
        type: 'session_resumable',
        state: {
          harness: 'claude',
          data: {
            sessionId,
            tokensSoFar: { inputTokens: 10_704, cachedInputTokens: 10_000, cacheWriteInputTokens: 700, outputTokens: 150 }
          }
        }
      },
      {
        type: 'turn_ended',
        turn: {
          outcome: 'completed',
          durationMs: 1200,
          inputTokens: 4102,
          cachedInputTokens: 5000,
          cacheWriteInputTokens: 100,
          outputTokens: 30
        }
      }
    ]);
  });

  it('says no cache writes for the first turn of a session saved before they were counted, and each turn its own from then on', () => {
    // Arrange
    const sessionId = crypto.randomUUID();
    const tokensSoFar = { inputTokens: 6602, cachedInputTokens: 5000, outputTokens: 120 };
    const saved = claudeResumeDataSchema.parse({ sessionId, tokensSoFar });

    // Act
    const events = readFrom(
      saved,
      result({ modelUsage: { opus: usage(4, 10_000, 700, 150) } }),
      result({ modelUsage: { opus: usage(6, 15_000, 780, 160) } })
    );

    // Assert
    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { inputTokens: 4102, cachedInputTokens: 5000, cacheWriteInputTokens: 0, outputTokens: 30 } },
      { turn: { inputTokens: 5082, cachedInputTokens: 5000, cacheWriteInputTokens: 80, outputTokens: 10 } }
    ]);
  });

  it('reads a turn that ended on an error of the API as failed, though the SDK calls it a success', () => {
    const events = read(result({ subtype: 'success', is_error: true, terminal_reason: 'api_error' }));

    expect(events).toEqual([
      {
        type: 'turn_ended',
        turn: { outcome: 'failed', durationMs: 1200, inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 }
      }
    ]);
  });

  it('reads the start of each turn, and nothing else of the system messages', () => {
    const events = read({ type: 'system', subtype: 'init', session_id: 's1' }, { type: 'system', subtype: 'status' });

    expect(events.at(-1)).toEqual({ type: 'turn_started' });
    expect(events.filter(({ type }) => type !== 'session_resumable')).toEqual([{ type: 'turn_started' }]);
  });

  it('gives what continues the session with its first turn, and again only when the session changes', () => {
    const init = (sessionId: string) => ({ type: 'system', subtype: 'init', session_id: sessionId });

    const events = read(init('s1'), init('s1'), init('s2'));

    expect(events).toEqual([
      { type: 'session_resumable', state: { harness: 'claude', data: { sessionId: 's1', tokensSoFar: noTokens } } },
      { type: 'turn_started' },
      { type: 'turn_started' },
      { type: 'session_resumable', state: { harness: 'claude', data: { sessionId: 's2', tokensSoFar: noTokens } } },
      { type: 'turn_started' }
    ]);
  });
});
