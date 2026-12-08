import { describe, expect, it } from 'vitest';

import { clientEventSchema } from '../src/index.ts';

const conversationId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('clientEventSchema', () => {
  it('trims the content of a conversation event', () => {
    expect(clientEventSchema.parse({ type: 'send', conversationId, content: '  hi \n' })).toEqual({
      type: 'send',
      conversationId,
      content: 'hi'
    });
  });

  it.each([
    ['blank content', { type: 'send', conversationId, content: '   ' }],
    ['a conversation id that is not a UUID', { type: 'subscribe', conversationId: '1' }],
    ['an unknown type', { type: 'shout', conversationId }],
    ['an unknown field', { type: 'subscribe', conversationId, admin: true }]
  ])('rejects %s', (_case, event) => {
    expect(clientEventSchema.safeParse(event).success).toBe(false);
  });
});
