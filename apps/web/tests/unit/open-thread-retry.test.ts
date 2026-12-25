import { describe, expect, it } from 'vitest';

import { MAX_MESSAGE_FILES } from '@cortex/protocol';

import {
  type OpenThreadState,
  type SpokenMessage,
  type ThreadEntry,
  type TurnEnd,
  noOpenThread
} from '~/state/open-thread/open-thread.reducer';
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
const asked = (id: string, model: 'claude-opus-5-5' | null = 'claude-opus-5-5', changes: Partial<SpokenMessage> = {}): ThreadEntry => ({
  role: 'user',
  id,
  content: id,
  model,
  ...changes
});
const fileOf = (filename: string) => ({ id: filename, filename, contentType: 'text/plain', size: 5 });
const [plan, photo] = [fileOf('plan.txt'), fileOf('photo.png')];
const reply: ThreadEntry = { role: 'assistant', content: 'So far' };

const retryAfter = (entries: ThreadEntry[], changes: Partial<OpenThreadState> = {}) =>
  retryOf({ ...noOpenThread, threadId: 'a', entries, ...changes });

describe('open-thread, trying a turn again', () => {
  it.each<[string, ThreadEntry[], Partial<OpenThreadState>, ReturnType<typeof retryOf>]>([
    ['a turn that failed', [asked('one'), reply, ended('failed')], {}, { content: 'one', files: [], messageId: 'one' }],
    ['a turn the server stopped in', [asked('one'), ended('interrupted')], {}, { content: 'one', files: [], messageId: 'one' }],
    [
      'the last turn alone',
      [asked('one'), reply, ended('completed'), asked('two'), ended('failed')],
      {},
      { content: 'two', files: [], messageId: 'two' }
    ],
    [
      'all that was said in the turn, from the message that started it',
      [asked('one'), asked('two', null), ended('failed')],
      {},
      { content: 'one\n\ntwo', files: [], messageId: 'one' }
    ],
    [
      'the files of all of them, also when one says nothing',
      [asked('one', undefined, { files: [plan] }), asked('two', null, { content: '', files: [photo] }), ended('failed')],
      {},
      { content: 'one', files: [plan, photo], messageId: 'one' }
    ],
    [
      'not more files than go with one message',
      [
        asked('one', undefined, { files: Array.from({ length: MAX_MESSAGE_FILES }, () => plan) }),
        asked('two', null, { files: [photo] }),
        ended('failed')
      ],
      {},
      null
    ],
    [
      'an agent that died in its turn',
      [asked('one'), reply],
      { error: 'The agent stopped' },
      { content: 'one', files: [], messageId: 'one' }
    ],
    ['a message nobody answered', [asked('one')], {}, { content: 'one', files: [], messageId: 'one' }],
    [
      'the last message, after one whose turn never ended',
      [asked('one'), reply, asked('two'), ended('failed')],
      {},
      { content: 'two', files: [], messageId: 'two' }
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
