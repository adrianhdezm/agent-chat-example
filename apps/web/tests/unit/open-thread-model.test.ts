import { describe, expect, it } from 'vitest';

import type { ModelId, ServerEvent, ThreadMessage } from '@cortex/protocol';

import { type OpenThreadState, noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';
import { pendingSwitch } from '~/state/open-thread/open-thread.selectors';

const open: OpenThreadState = { ...noOpenThread, threadId: 'a' };

function receive(state: OpenThreadState, ...events: ServerEvent[]): OpenThreadState {
  return events.reduce((current, event) => openThreadReducer(current, { type: 'received', event }), state);
}

describe('open-thread, its model', () => {
  const user = (content: string, seq: number, model: ModelId | null): ThreadMessage => ({
    id: `user-${content}`,
    threadId: 'a',
    role: 'user',
    content,
    seq,
    commandId: `send-${content}`,
    model,
    createdAt: '2026-01-01T00:00:00Z'
  });
  const said = (message: ThreadMessage): ServerEvent => ({ type: 'message_added', threadId: 'a', message });
  const switches = ({ entries }: OpenThreadState) =>
    entries.flatMap((entry) => (entry.role === 'user' ? [[entry.content, entry.switchedTo ?? null]] : []));
  const history = [user('one', 1, 'claude-opus-5-5'), user('two', 2, 'claude-haiku-5-5'), user('three', 3, 'claude-haiku-5-5')];

  it('is said above the first message whose turn runs on another model, as it comes and when the thread is opened', () => {
    const expected = [
      ['one', null],
      ['two', 'claude-haiku-5-5'],
      ['three', null]
    ];

    const live = receive(open, ...history.map(said));
    const opened = receive(open, {
      type: 'subscribed',
      threadId: 'a',
      messages: history,
      turns: [],
      toolCalls: [],
      isWorking: false,
      partialReply: null,
      queuedMessages: []
    });

    expect(switches(live)).toEqual(expected);
    expect(switches(opened)).toEqual(expected);
  });

  it('is not said for a message that names no model, nor after one', () => {
    const state = receive(open, said(user('one', 1, null)), said(user('two', 2, 'claude-haiku-5-5')), said(user('three', 3, null)));

    expect(switches(state)).toEqual([
      ['one', null],
      ['two', null],
      ['three', null]
    ]);
  });

  it('waits at the end from the pick until it is taken back, or a message takes it to the server', () => {
    // Arrange
    const begun = receive(open, said(user('one', 1, 'claude-opus-5-5')));
    const pick = (state: OpenThreadState, model: ModelId | null) => openThreadReducer(state, { type: 'model_chosen', model });
    const pending = (state: OpenThreadState) => pendingSwitch(state, 'claude-opus-5-5');

    // Act
    const picked = pick(begun, 'claude-haiku-5-5');
    const sent = openThreadReducer(picked, { type: 'sent', content: 'two', commandId: 'send-two', model: 'claude-haiku-5-5' });
    const started = receive(sent, said(user('two', 2, 'claude-haiku-5-5')));

    // Assert
    expect(pending(pick(open, 'claude-haiku-5-5'))).toBeNull();
    expect(pending(pick(begun, 'claude-opus-5-5'))).toBeNull();
    expect(pending(picked)).toBe('claude-haiku-5-5');
    expect(pending(pick(picked, null))).toBeNull();
    expect(pending(sent)).toBeNull();
    expect(pending(started)).toBeNull();
    expect(pending(pick(started, 'claude-opus-5-5'))).toBe('claude-opus-5-5');
  });

  it('says which model ran a turn by the message before its end, as it ends and when the thread is opened', () => {
    // Arrange
    const turn = { outcome: 'completed', durationMs: 1200, inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } as const;
    const ended = (seq: number): ServerEvent => ({ type: 'turn_ended', threadId: 'a', ...turn, seq });
    const ranOn = ({ entries }: OpenThreadState) => entries.flatMap((entry) => (entry.role === 'turn_ended' ? [entry.model ?? null] : []));
    const one = user('one', 1, 'claude-opus-5-5');
    const two = user('two', 3, 'claude-haiku-5-5');

    // Act: two turns the messages started, and one the agent began by itself after.
    const live = receive(open, said(one), ended(2), said(two), ended(4), ended(5));
    const opened = receive(open, {
      type: 'subscribed',
      threadId: 'a',
      messages: [one, two],
      turns: [2, 4, 5].map((seq) => ({ ...turn, seq })),
      toolCalls: [],
      isWorking: false,
      partialReply: null,
      queuedMessages: []
    });
    const unnamed = receive(open, said(user('one', 1, null)), ended(2));

    // Assert
    expect(ranOn(live)).toEqual(['claude-opus-5-5', 'claude-haiku-5-5', 'claude-haiku-5-5']);
    expect(ranOn(opened)).toEqual(ranOn(live));
    expect(ranOn(unnamed)).toEqual([null]);
  });

  it('keeps the model that is picked until another agent is, which has models of its own', () => {
    const picked = openThreadReducer(open, { type: 'model_chosen', model: 'claude-fable-5-2' });
    const withOther = openThreadReducer(picked, { type: 'agent_chosen', agentId: 'reviewer' });

    expect(picked.chosenModel).toBe('claude-fable-5-2');
    expect(withOther).toMatchObject({ chosenAgentId: 'reviewer', chosenModel: null });
  });
});
