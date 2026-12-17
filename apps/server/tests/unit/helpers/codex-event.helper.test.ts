import type { ThreadEvent } from '@openai/codex-sdk';
import { describe, expect, it } from 'vitest';

import { type CodexResumeData, createCodexEventReader } from '../../../src/helpers/codex-event.helper.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Reads events with only the fields the helper uses, in order, with one reader. */
function read(resumed: CodexResumeData | undefined, ...events: Record<string, unknown>[]): AgentEvent[] {
  const reader = createCodexEventReader(resumed);
  return events.flatMap((event) => reader(event as unknown as ThreadEvent));
}

const noTokens = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

const usage = { input_tokens: 1200, cached_input_tokens: 900, cache_write_input_tokens: 0, output_tokens: 30, reasoning_output_tokens: 10 };

describe('codex-event.helper', () => {
  it('gives the thread to continue when it starts, and only once', () => {
    const events = read(undefined, { type: 'thread.started', thread_id: 't1' }, { type: 'thread.started', thread_id: 't1' });

    expect(events).toEqual([{ type: 'session_resumable', state: { harness: 'codex', data: { threadId: 't1', tokensSoFar: noTokens } } }]);
  });

  it('says nothing more when the thread it resumed goes on', () => {
    expect(read({ threadId: 't1', tokensSoFar: noTokens }, { type: 'thread.started', thread_id: 't1' })).toEqual([]);
  });

  it('says the session was reset when another thread starts than the one to resume, and counts its tokens from zero', () => {
    const events = read(
      { threadId: 'gone', tokensSoFar: { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 20 } },
      { type: 'thread.started', thread_id: 't2' },
      { type: 'turn.completed', usage }
    );

    expect(events).toMatchObject([
      { type: 'session_reset' },
      { type: 'session_resumable', state: { harness: 'codex', data: { threadId: 't2', tokensSoFar: noTokens } } },
      { type: 'session_resumable' },
      { type: 'turn_ended', turn: { inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } }
    ]);
  });

  it('gives a turn of a resumed thread its own tokens, and the new total to continue from', () => {
    const events = read(
      { threadId: 't1', tokensSoFar: { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 20 } },
      { type: 'thread.started', thread_id: 't1' },
      { type: 'turn.completed', usage }
    );

    expect(events).toMatchObject([
      {
        type: 'session_resumable',
        state: { data: { threadId: 't1', tokensSoFar: { inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } } }
      },
      { type: 'turn_ended', turn: { outcome: 'completed', inputTokens: 200, cachedInputTokens: 100, outputTokens: 10 } }
    ]);
  });

  it('reads a turn: its tools by their common names, its reply whole, and its tokens', () => {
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

  it('shows a tool of a turn whose id a stopped turn had used, as Codex starts its ids again', () => {
    const command = (text: string) => ({ id: 'item_1', type: 'command_execution', command: text, aggregated_output: '' });

    const events = read(
      undefined,
      { type: 'turn.started' },
      { type: 'item.started', item: { ...command('sleep 60'), status: 'in_progress' } },
      { type: 'turn.started' },
      { type: 'item.started', item: { ...command('pwd'), status: 'in_progress' } }
    );

    expect(events.filter(({ type }) => type === 'tool_started')).toMatchObject([
      { toolInput: { command: 'sleep 60' } },
      { toolInput: { command: 'pwd' } }
    ]);
  });

  it('shows a web search once Codex says what it is for, which is when it is done', () => {
    const search = (query: string) => ({ id: 'w1', type: 'web_search', query });

    const events = read(undefined, { type: 'item.started', item: search('') }, { type: 'item.completed', item: search('node lts') });

    expect(events).toMatchObject([
      { type: 'tool_started', toolUseId: 'w1', toolInput: { query: 'node lts' } },
      { type: 'tool_finished', toolUseId: 'w1' }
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

  it('gives a command without the shell Codex runs it in', () => {
    const item = { id: 'c1', type: 'command_execution', command: "/bin/zsh -lc 'ls -A1p'", status: 'in_progress' };

    expect(read(undefined, { type: 'item.started', item })).toMatchObject([{ type: 'tool_started', toolInput: { command: 'ls -A1p' } }]);
  });

  it('gives why a turn failed as the last thing said in it, as Claude does', () => {
    const message = "The 'gpt-x' model is not supported.";

    const events = read(undefined, { type: 'turn.started' }, { type: 'error', message }, { type: 'turn.failed', error: { message } });

    expect(events).toMatchObject([
      { type: 'turn_started' },
      { type: 'trouble', message },
      { type: 'text', text: message },
      { type: 'turn_ended', turn: { outcome: 'failed', inputTokens: 0 } }
    ]);
  });

  it('goes on with a turn in which Codex lost its connection and got it back', () => {
    const message = 'Reconnecting... 1/5 (stream disconnected before completion)';

    const events = read(
      undefined,
      { type: 'turn.started' },
      { type: 'error', message },
      { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'Done.' } },
      { type: 'turn.completed', usage }
    );

    expect(events).toMatchObject([
      { type: 'turn_started' },
      { type: 'trouble', message },
      { type: 'text', text: 'Done.' },
      { type: 'turn_ended', turn: { outcome: 'completed' } }
    ]);
  });

  it('leaves out a blank reply', () => {
    expect(read(undefined, { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: '\n' } })).toEqual([]);
  });
});
