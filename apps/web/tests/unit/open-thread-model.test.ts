import { describe, expect, it } from 'vitest';

import type { Effort, ModelId, ServerEvent, ThreadMessage } from '@cortex/protocol';

import type { Run } from '~/helpers/run.helper';
import { type OpenThreadState, noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';
import { pendingSwitch } from '~/state/open-thread/open-thread.selectors';

const open: OpenThreadState = { ...noOpenThread, threadId: 'a' };

function receive(state: OpenThreadState, ...events: ServerEvent[]): OpenThreadState {
  return events.reduce((current, event) => openThreadReducer(current, { type: 'received', event }), state);
}

describe('open-thread, its model and effort', () => {
  const user = (content: string, seq: number, model: ModelId | null, effort: Effort | null = model && 'medium'): ThreadMessage => ({
    id: `user-${content}`,
    threadId: 'a',
    role: 'user',
    content,
    files: [],
    seq,
    commandId: `send-${content}`,
    model,
    effort,
    createdAt: '2026-01-01T00:00:00Z'
  });
  const said = (message: ThreadMessage): ServerEvent => ({ type: 'message_added', threadId: 'a', message });
  const opened = (messages: ThreadMessage[], turns: { seq: number }[] = []): ServerEvent => ({
    type: 'subscribed',
    threadId: 'a',
    messages,
    turns: turns.map(({ seq }) => ({ ...turn, seq })),
    toolCalls: [],
    isWorking: false,
    partialReply: null,
    queuedMessages: []
  });
  const turn = {
    outcome: 'completed',
    durationMs: 1200,
    inputTokens: 1200,
    cachedInputTokens: 900,
    cacheWriteInputTokens: 200,
    outputTokens: 30
  } as const;
  const switches = ({ entries }: OpenThreadState) =>
    entries.flatMap((entry) => (entry.role === 'user' ? [[entry.content, entry.switched ?? null]] : []));

  it('says a switch above the first message whose turn runs with another model or effort, as it comes and when the thread is opened', () => {
    const history = [
      user('one', 1, 'claude-opus-5-5'),
      user('two', 2, 'claude-haiku-5-5'),
      user('three', 3, 'claude-haiku-5-5'),
      user('four', 4, 'claude-haiku-5-5', 'max'),
      user('five', 5, 'claude-opus-5', 'high'),
      user('six', 6, 'claude-haiku-4-5', null)
    ];
    const expected = [
      ['one', null],
      ['two', { model: 'claude-haiku-5-5' }],
      ['three', null],
      ['four', { effort: 'max' }],
      ['five', { model: 'claude-opus-5', effort: 'high' }],
      ['six', { model: 'claude-haiku-4-5' }]
    ];

    expect(switches(receive(open, ...history.map(said)))).toEqual(expected);
    expect(switches(receive(open, opened(history)))).toEqual(expected);
  });

  it('says no switch for a message that names no model, nor after one', () => {
    const state = receive(open, said(user('one', 1, null)), said(user('two', 2, 'claude-haiku-5-5')), said(user('three', 3, null)));

    expect(switches(state)).toEqual([
      ['one', null],
      ['two', null],
      ['three', null]
    ]);
  });

  it('has a switch wait at the end from the pick until it is taken back, or a message takes it to the server', () => {
    // Arrange: a thread on Opus with its own effort, and what the pickers show for each pick.
    const thread = { model: 'claude-opus-5-5', effort: null } as const;
    const onOpus: Run = { model: 'claude-opus-5-5', effort: 'medium' };
    const onHaiku: Run = { model: 'claude-haiku-5-5', effort: 'medium' };
    const begun = receive(open, said(user('one', 1, 'claude-opus-5-5')));
    const sent = openThreadReducer(begun, {
      type: 'sent',
      content: 'two',
      files: [],
      commandId: 'send-two',
      model: 'claude-haiku-5-5',
      effort: null,
      isReplacement: false
    });
    const started = receive(sent, said(user('two', 2, 'claude-haiku-5-5')));

    // Assert
    expect(pendingSwitch(open, thread, onHaiku)).toBeNull();
    expect(pendingSwitch(begun, thread, onOpus)).toBeNull();
    expect(pendingSwitch(begun, thread, onHaiku)).toEqual({ model: 'claude-haiku-5-5' });
    expect(pendingSwitch(begun, thread, { ...onOpus, effort: 'max' })).toEqual({ effort: 'max' });
    expect(pendingSwitch(sent, thread, onHaiku)).toBeNull();
    expect(pendingSwitch(started, thread, onHaiku)).toBeNull();
    expect(pendingSwitch(started, thread, onOpus)).toEqual({ model: 'claude-opus-5-5' });
  });

  it('has no switch wait for what went with a message that was given to the turn under way, which names no model', () => {
    // Arrange
    const thread = { model: 'claude-haiku-5-5', effort: null } as const;
    const onHaiku: Run = { model: 'claude-haiku-5-5', effort: 'medium' };
    const begun = receive(open, said(user('one', 1, 'claude-opus-5-5')));
    const sent = openThreadReducer(begun, {
      type: 'sent',
      content: 'two',
      files: [],
      commandId: 'send-two',
      model: 'claude-haiku-5-5',
      effort: null,
      isReplacement: false
    });

    // Act
    const given = receive(sent, said(user('two', 2, null)));

    // Assert: the thread is on its way to the model, which the next message that starts a turn says.
    expect(pendingSwitch(given, thread, onHaiku)).toBeNull();
    expect(given.entries.at(-1)).not.toHaveProperty('switched');
  });

  it('says which model ran a turn and with what effort by the message before its end, as it ends and when the thread is opened', () => {
    // Arrange
    const ended = (seq: number): ServerEvent => ({ type: 'turn_ended', threadId: 'a', ...turn, seq });
    const ranWith = ({ entries }: OpenThreadState) =>
      entries.flatMap((entry) => (entry.role === 'turn_ended' ? [[entry.model ?? null, entry.effort ?? null]] : []));
    const one = user('one', 1, 'claude-opus-5-5');
    const two = user('two', 3, 'claude-haiku-5-5', 'max');
    const three = user('three', 6, 'claude-haiku-4-5', null);

    // Act: turns the messages started, and one the agent began by itself after the second.
    const live = receive(open, said(one), ended(2), said(two), ended(4), ended(5), said(three), ended(7));
    const again = receive(open, opened([one, two, three], [{ seq: 2 }, { seq: 4 }, { seq: 5 }, { seq: 7 }]));
    const unnamed = receive(open, said(user('one', 1, null)), ended(2));

    // Assert
    expect(ranWith(live)).toEqual([
      ['claude-opus-5-5', 'medium'],
      ['claude-haiku-5-5', 'max'],
      ['claude-haiku-5-5', 'max'],
      ['claude-haiku-4-5', null]
    ]);
    expect(ranWith(again)).toEqual(ranWith(live));
    expect(ranWith(unnamed)).toEqual([[null, null]]);
  });

  it('keeps the model and the effort that are picked until they are taken back, or another agent is picked, which has its own', () => {
    const picked = [
      { type: 'model_chosen', model: 'claude-fable-5-2' },
      { type: 'effort_chosen', effort: 'max' }
    ] as const;
    const state = picked.reduce(openThreadReducer, open);

    expect(state).toMatchObject({ chosenModel: 'claude-fable-5-2', chosenEffort: 'max' });
    expect(openThreadReducer(state, { type: 'switch_undone' })).toMatchObject({ chosenModel: null, chosenEffort: null });
    expect(openThreadReducer(state, { type: 'agent_chosen', agentId: 'reviewer' })).toMatchObject({
      chosenAgentId: 'reviewer',
      chosenModel: null,
      chosenEffort: null
    });
  });
});
