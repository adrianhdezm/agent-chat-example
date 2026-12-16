import type { ThreadEvent } from '@openai/codex-sdk';
import { describe, expect, it } from 'vitest';

import { createCodexEventReader } from '../../../src/helpers/codex-event.helper.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Reads events with only the fields the helper uses, in order, with one reader. */
function read(resumedThreadId: string | undefined, ...events: Record<string, unknown>[]): AgentEvent[] {
  const reader = createCodexEventReader(resumedThreadId);
  return events.flatMap((event) => reader(event as unknown as ThreadEvent));
}

const usage = { input_tokens: 1200, cached_input_tokens: 900, cache_write_input_tokens: 0, output_tokens: 30, reasoning_output_tokens: 10 };

describe('codex-event.helper', () => {
  it('gives the thread to continue when it starts, and only once', () => {
    const events = read(undefined, { type: 'thread.started', thread_id: 't1' }, { type: 'thread.started', thread_id: 't1' });

    expect(events).toEqual([{ type: 'session_resumable', state: { harness: 'codex', data: { threadId: 't1' } } }]);
  });

  it('says nothing more when the thread it resumed goes on', () => {
    expect(read('t1', { type: 'thread.started', thread_id: 't1' })).toEqual([]);
  });

  it('says the session was reset when Codex starts another thread than the one it was to resume', () => {
    const events = read('gone', { type: 'thread.started', thread_id: 't2' });

    expect(events).toEqual([
      { type: 'session_reset' },
      { type: 'session_resumable', state: { harness: 'codex', data: { threadId: 't2' } } }
    ]);
  });

  it('reads a turn: its tools by their common names, its reply whole, and its own tokens', () => {
    // Arrange
    const command = { id: 'c1', type: 'command_execution', command: 'ls', aggregated_output: '' };

    // Act
    const events = read(
      undefined,
      { type: 'turn.started' },
      { type: 'item.started', item: { ...command, status: 'in_progress' } },
      { type: 'item.completed', item: { ...command, status: 'failed', exit_code: 1 } },
      { type: 'item.started', item: { id: 'r1', type: 'reasoning', text: 'hm' } },
      { type: 'item.completed', item: { id: 'w1', type: 'web_search', query: 'codex' } },
      { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'Done.' } },
      { type: 'turn.completed', usage }
    );

    // Assert
    expect(events).toMatchObject([
      { type: 'turn_started' },
      { type: 'tool_started', toolUseId: 'c1', toolName: 'bash', nativeToolName: 'command_execution', toolInput: { command: 'ls' } },
      { type: 'tool_finished', toolUseId: 'c1', isError: true },
      { type: 'tool_started', toolUseId: 'w1', toolName: 'webSearch', nativeToolName: 'web_search', toolInput: { query: 'codex' } },
      { type: 'tool_finished', toolUseId: 'w1', isError: false },
      { type: 'text', text: 'Done.' },
      { type: 'turn_ended', turn: { outcome: 'completed', inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } }
    ]);
  });

  it('shows files Codex changed as a fileChange, in the protocol’s words', () => {
    const changes = [
      { path: 'a.ts', kind: 'update' },
      { path: 'b.ts', kind: 'add' }
    ];

    const events = read(undefined, { type: 'item.completed', item: { id: 'f1', type: 'file_change', changes, status: 'completed' } });

    expect(events).toEqual([
      {
        type: 'tool_started',
        toolUseId: 'f1',
        toolName: 'fileChange',
        nativeToolName: 'file_change',
        toolInput: {
          changes: [
            { path: 'a.ts', kind: 'updated' },
            { path: 'b.ts', kind: 'added' }
          ]
        }
      },
      { type: 'tool_finished', toolUseId: 'f1', isError: false }
    ]);
  });

  it('ends a failed turn once, though Codex says so twice', () => {
    const events = read(
      undefined,
      { type: 'turn.started' },
      { type: 'error', message: 'stream lost' },
      { type: 'turn.failed', error: { message: 'stream lost' } }
    );

    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([{ turn: { outcome: 'failed', inputTokens: 0 } }]);
  });

  it('leaves out a blank reply', () => {
    expect(read(undefined, { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: '\n' } })).toEqual([]);
  });
});
