import { describe, expect, it } from 'vitest';

import { MAX_MESSAGE_LENGTH, clientEventSchema } from '../src/index.ts';

const threadId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('clientEventSchema', () => {
  it('trims the content of a thread event', () => {
    expect(clientEventSchema.parse({ type: 'send', threadId, content: '  hi \n' })).toEqual({ type: 'send', threadId, content: 'hi' });
  });

  it.each([
    ['blank content', { type: 'send', threadId, content: '   ' }],
    ['content over the limit', { type: 'send', threadId, content: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }],
    ['a thread id that is not a UUID', { type: 'subscribe', threadId: '1' }],
    ['an unknown type', { type: 'shout', threadId }],
    ['an unknown field', { type: 'subscribe', threadId, admin: true }]
  ])('rejects %s', (_case, event) => {
    expect(clientEventSchema.safeParse(event).success).toBe(false);
  });
});
