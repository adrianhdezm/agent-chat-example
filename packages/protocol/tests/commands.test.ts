import { describe, expect, it } from 'vitest';

import { MAX_MESSAGE_FILES, MAX_MESSAGE_LENGTH, clientCommandSchema } from '../src/index.ts';

const threadId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';
const commandId = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a6b';

describe('commands', () => {
  it('trims the content of a message', () => {
    expect(clientCommandSchema.parse({ type: 'send', commandId, threadId, content: '  hi \n' })).toEqual({
      type: 'send',
      commandId,
      threadId,
      content: 'hi'
    });
  });

  it('takes a message without content when it has files', () => {
    expect(clientCommandSchema.safeParse({ type: 'send', commandId, threadId, content: ' ', fileIds: [commandId] }).success).toBe(true);
  });

  it.each([
    ['blank content', { type: 'send', commandId, threadId, content: '   ' }],
    ['blank content with no files', { type: 'send', commandId, threadId, content: ' ', fileIds: [] }],
    [
      'more files than a message takes',
      { type: 'send', commandId, threadId, content: 'hi', fileIds: Array.from({ length: MAX_MESSAGE_FILES + 1 }, () => commandId) }
    ],
    ['content over the limit', { type: 'send', commandId, threadId, content: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }],
    ['a thread id that is not a UUID', { type: 'subscribe', commandId, threadId: '1' }],
    ['a message to rewind to that is not a UUID', { type: 'rewind', commandId, threadId, messageId: '1' }],
    ['a message to take the place of that is not a UUID', { type: 'send', commandId, threadId, content: 'hi', rewindTo: '1' }],
    ['no command id', { type: 'stop', threadId }],
    ['a command id that is not a UUID', { type: 'stop', commandId: '1', threadId }],
    ['a message that waits named by no UUID', { type: 'send_now', commandId, threadId, sendId: '1' }],
    ['no message to take out of the queue', { type: 'unqueue', commandId, threadId }],
    ['a page that does not say whether it is in sight', { type: 'look', commandId, threadId }],
    ['an unknown type', { type: 'shout', commandId, threadId }],
    ['an unknown field', { type: 'subscribe', commandId, threadId, admin: true }]
  ])('rejects %s', (_case, command) => {
    expect(clientCommandSchema.safeParse(command).success).toBe(false);
  });
});
