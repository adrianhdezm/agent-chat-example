import { describe, expect, it } from 'vitest';

import { type OpenThreadState, type ThreadEntry, type TurnEnd, noOpenThread } from '~/state/open-thread/open-thread.reducer';
import { retryOf } from '~/state/open-thread/open-thread.selectors';

const ended = (outcome: TurnEnd['outcome']): ThreadEntry => ({
  role: 'turn_ended',
  outcome,
  durationMs: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteInputTokens: 0,
  outputTokens: 0
});
/** A message that starts a turn has its model; one given to the agent in a turn has none. */
const asked = (id: string, model: 'claude-opus-5-5' | null = 'claude-opus-5-5'): ThreadEntry => ({ role: 'user', id, content: id, model });
const reply: ThreadEntry = { role: 'assistant', content: 'So far' };

const retryAfter = (entries: ThreadEntry[], changes: Partial<OpenThreadState> = {}) =>
  retryOf({ ...noOpenThread, threadId: 'a', entries, ...changes });

describe('open-thread, trying a turn again', () => {
  it.each<[string, ThreadEntry[], Partial<OpenThreadState>, ReturnType<typeof retryOf>]>([
    ['a turn that failed', [asked('one'), reply, ended('failed')], {}, { content: 'one', messageId: 'one' }],
    ['a turn the server stopped in', [asked('one'), ended('interrupted')], {}, { content: 'one', messageId: 'one' }],
    [
      'the last turn alone',
      [asked('one'), reply, ended('completed'), asked('two'), ended('failed')],
      {},
      { content: 'two', messageId: 'two' }
    ],
    [
      'all that was said in the turn, from the message that started it',
      [asked('one'), asked('two', null), ended('failed')],
      {},
      { content: 'one\n\ntwo', messageId: 'one' }
    ],
    ['an agent that died in its turn', [asked('one'), reply], { error: 'The agent stopped' }, { content: 'one', messageId: 'one' }],
    ['a message nobody answered', [asked('one')], {}, { content: 'one', messageId: 'one' }],
    [
      'the last message, after one whose turn never ended',
      [asked('one'), reply, asked('two'), ended('failed')],
      {},
      { content: 'two', messageId: 'two' }
    ],
    ['not a turn that got done', [asked('one'), reply, ended('completed')], { error: 'An MCP server failed' }, null],
    ['not a turn the user stopped', [asked('one'), ended('stopped')], {}, null],
    ['not while the agent works', [asked('one')], { status: 'working' }, null],
    ['not a message only this client has', [{ role: 'user', content: 'one' }], { error: 'The thread is gone' }, null],
    ['nothing in an empty thread', [], { error: 'No' }, null]
  ])('is offered for %s', (_case, entries, changes, expected) => {
    expect(retryAfter(entries, changes)).toEqual(expected);
  });
});
