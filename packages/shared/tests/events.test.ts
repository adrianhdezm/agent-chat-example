import { describe, expect, it } from 'vitest';

import { clientEventSchema } from '../src/index.ts';

const chatId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('clientEventSchema', () => {
  it('trims the content of a chat event', () => {
    expect(clientEventSchema.parse({ type: 'chat', chatId, content: '  hi \n' })).toEqual({ type: 'chat', chatId, content: 'hi' });
  });

  it.each([
    ['blank content', { type: 'chat', chatId, content: '   ' }],
    ['a chat id that is not a UUID', { type: 'subscribe', chatId: '1' }],
    ['an unknown type', { type: 'shout', chatId }],
    ['an unknown field', { type: 'subscribe', chatId, admin: true }]
  ])('rejects %s', (_case, event) => {
    expect(clientEventSchema.safeParse(event).success).toBe(false);
  });
});
