import { describe, expect, it } from 'vitest';

import type { ServerEvent, ThreadMessage } from '@cortex/protocol';

import { type OpenThreadState, type SpokenMessage, noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';

const open: OpenThreadState = { ...noOpenThread, threadId: 'a' };

function receive(state: OpenThreadState, ...events: ServerEvent[]): OpenThreadState {
  return events.reduce((current, event) => openThreadReducer(current, { type: 'received', event }), state);
}

/** The id of the `send` of a message, which the server gives back with what answers it. */
const sendOf = (content: string) => `send-${content}`;

/** A message of the user's as the server keeps it, and as the screen then holds it. */
function stored(content: string): ThreadMessage {
  return {
    id: `user-${content}`,
    threadId: 'a',
    role: 'user',
    content,
    files: [],
    seq: 1,
    commandId: sendOf(content),
    model: null,
    effort: null,
    createdAt: '2026-01-01T00:00:00Z'
  };
}
const added = (content: string): ServerEvent => ({ type: 'message_added', threadId: 'a', message: stored(content) });
const said = (content: string): SpokenMessage => ({
  id: `user-${content}`,
  role: 'user',
  content,
  files: [],
  createdAt: '2026-01-01T00:00:00Z'
});

describe('open-thread, its messages that wait', () => {
  const waits = (content: string, isNext = false) => ({ content, files: [], commandId: sendOf(content), isNext });
  const working: OpenThreadState = { ...open, status: 'working', queuedMessages: [waits('two'), waits('three')] };
  const queue = (...queuedMessages: ReturnType<typeof waits>[]): ServerEvent => ({
    type: 'queue_changed',
    threadId: 'a',
    queuedMessages
  });

  it('takes them as the server says they are, once one was put first or taken out, and says nothing of the agent by it', () => {
    const state = receive({ ...working, trouble: 'Reconnecting... 1/5' }, queue(waits('three', true), waits('two')));

    expect(state).toEqual({ ...working, trouble: 'Reconnecting... 1/5', queuedMessages: [waits('three', true), waits('two')] });
  });

  it('has one that was given to the agent in its turn wait no longer, wherever it waited', () => {
    const state = receive(working, added('three'));

    expect(state.queuedMessages).toEqual([waits('two')]);
    expect(state.entries).toEqual([{ ...said('three'), hasWaited: true }]);
  });

  it('gives the message box one it asked out of the queue, once the server says it is out', () => {
    const asked = openThreadReducer(working, { type: 'edit_requested', commandId: sendOf('two') });

    const stillIn = receive(asked, queue(waits('three', true), waits('two')));
    const out = receive(stillIn, queue(waits('three', true)));

    expect(stillIn).toMatchObject({ editRequest: sendOf('two'), editedMessage: null });
    expect(out).toMatchObject({
      queuedMessages: [waits('three', true)],
      editRequest: null,
      editedMessage: { content: 'two', files: [], commandId: sendOf('two') }
    });
  });

  it('leaves one it asked out of the queue as said, when its turn started first', () => {
    const asked = openThreadReducer(working, { type: 'edit_requested', commandId: sendOf('two') });

    const state = receive(asked, added('two'), queue(waits('three')));

    expect(state).toMatchObject({ editRequest: null, editedMessage: null, queuedMessages: [waits('three')] });
    expect(state.entries).toEqual([{ ...said('two'), hasWaited: true }]);
  });

  it('does not take one out of the queue that another client took out', () => {
    expect(receive(working, queue(waits('three')))).toMatchObject({ editedMessage: null, queuedMessages: [waits('three')] });
  });

  it.each([
    ['a message that takes the place of one in the thread', true, { content: 'two', files: [], commandId: sendOf('two') }],
    ['the message box', false, null]
  ])('has the edited one until it is sent again: after a send from %s', (_from, isAside, editedMessage) => {
    const editing: OpenThreadState = { ...open, editedMessage: { content: 'two', files: [], commandId: sendOf('two') } };

    const state = openThreadReducer(editing, {
      type: 'sent',
      content: 'x',
      files: [],
      commandId: 'send-x',
      model: null,
      effort: null,
      isAside
    });

    expect(state.editedMessage).toEqual(editedMessage);
  });

  it.each<OpenThreadState['status']>(['working', 'idle'])(
    'keeps them in a thread that is %s, which it stays, as one more is refused',
    (status) => {
      const refusal: ServerEvent = { type: 'command_rejected', threadId: 'a', commandId: sendOf('x'), reason: 'No' };
      const sent = openThreadReducer(
        { ...working, status },
        { type: 'sent', content: 'x', files: [], commandId: sendOf('x'), model: null, effort: null, isAside: false }
      );

      const state = receive(sent, refusal);

      expect(state).toMatchObject({ status, entries: [], queuedMessages: working.queuedMessages, error: 'No' });
      expect(state.refusedMessages).toHaveLength(1);
    }
  );
});
