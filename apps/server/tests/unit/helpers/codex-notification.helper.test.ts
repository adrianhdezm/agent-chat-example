import { describe, expect, it } from 'vitest';

import { createCodexNotificationReader } from '../../../src/helpers/codex-notification.helper.ts';

const THREAD = 't1';

const notify = (method: string, params: Record<string, unknown>) => ({ method, params: { threadId: THREAD, ...params } });
const tokens = (inputTokens: number, outputTokens: number) =>
  notify('thread/tokenUsage/updated', { tokenUsage: { total: { inputTokens, cachedInputTokens: 0, outputTokens, totalTokens: 0 } } });
const turnCompleted = (status: string) => notify('turn/completed', { turn: { id: 'u1', status, durationMs: 20 } });

/** Reads notifications of one thread that was just opened, leaving out what opening it gives. */
function read(...notifications: unknown[]) {
  const reader = createCodexNotificationReader();
  reader.opened(THREAD);
  return notifications.flatMap((notification) => reader.read(notification));
}

describe('codex-notification.helper', () => {
  it('gives a reply in pieces, then whole', () => {
    const events = read(
      notify('turn/started', { turn: {} }),
      notify('item/started', { item: { type: 'agentMessage', id: 'm1', text: '' } }),
      notify('item/agentMessage/delta', { itemId: 'm1', delta: 'Hel' }),
      notify('item/agentMessage/delta', { itemId: 'm1', delta: 'lo' }),
      notify('item/completed', { item: { type: 'agentMessage', id: 'm1', text: 'Hello' } })
    );

    expect(events).toEqual([
      { type: 'turn_started' },
      { type: 'text_delta', text: 'Hel' },
      { type: 'text_delta', text: 'lo' },
      { type: 'text', text: 'Hello' }
    ]);
  });

  it('names tools by their common names, and says a search once it knows what for', () => {
    const command = { type: 'commandExecution', id: 'c1', command: 'ls' };
    const change = { type: 'fileChange', id: 'f1', changes: [{ path: 'a.ts', kind: { type: 'add' }, diff: '' }] };

    const events = read(
      notify('item/started', { item: { ...command, status: 'inProgress' } }),
      notify('item/completed', { item: { ...command, status: 'failed' } }),
      notify('item/completed', { item: { ...change, status: 'completed' } }),
      notify('item/started', { item: { type: 'webSearch', id: 'w1', query: '' } }),
      notify('item/completed', { item: { type: 'webSearch', id: 'w1', query: 'codex' } })
    );

    expect(events).toEqual([
      { type: 'tool_started', toolUseId: 'c1', toolName: 'bash', nativeToolName: 'commandExecution', toolInput: { command: 'ls' } },
      { type: 'tool_finished', toolUseId: 'c1', isError: true },
      {
        type: 'tool_started',
        toolUseId: 'f1',
        toolName: 'fileChange',
        nativeToolName: 'fileChange',
        toolInput: { changes: [{ path: 'a.ts', kind: 'added' }] }
      },
      { type: 'tool_finished', toolUseId: 'f1', isError: false },
      { type: 'tool_started', toolUseId: 'w1', toolName: 'webSearch', nativeToolName: 'webSearch', toolInput: { query: 'codex' } },
      { type: 'tool_finished', toolUseId: 'w1', isError: false }
    ]);
  });

  it('gives each turn its own tokens, a stopped one too', () => {
    const events = read(tokens(100, 5), tokens(250, 9), turnCompleted('completed'), tokens(400, 12), turnCompleted('interrupted'));

    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { outcome: 'completed', inputTokens: 250, outputTokens: 9 } },
      { turn: { outcome: 'stopped', inputTokens: 150, outputTokens: 3 } }
    ]);
  });

  it('goes on from the saved tokens of a thread, and from none when another was opened in its place', () => {
    const tokensSoFar = { inputTokens: 100, cachedInputTokens: 0, outputTokens: 5 };
    const kept = createCodexNotificationReader({ threadId: THREAD, tokensSoFar });
    const lost = createCodexNotificationReader({ threadId: 'gone', tokensSoFar });

    const keptEvents = [...kept.opened(THREAD), kept.read(tokens(250, 9)), kept.read(turnCompleted('completed'))].flat();
    const lostEvents = [...lost.opened(THREAD), lost.read(tokens(250, 9)), lost.read(turnCompleted('completed'))].flat();

    expect(keptEvents).toMatchObject([{ type: 'session_resumable' }, { type: 'turn_ended', turn: { inputTokens: 150 } }]);
    expect(lostEvents).toMatchObject([
      { type: 'session_reset' },
      { type: 'session_resumable' },
      { type: 'session_resumable' },
      { type: 'turn_ended', turn: { inputTokens: 250 } }
    ]);
  });

  it('passes over other threads and what a thread does not show', () => {
    const events = read(
      { method: 'turn/started', params: { threadId: 'a-subagent' } },
      notify('item/started', { item: { type: 'reasoning', id: 'r1' } }),
      notify('thread/status/changed', { status: { type: 'idle' } })
    );

    expect(events).toEqual([]);
  });
});
