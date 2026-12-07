import { describe, expect, it } from 'vitest';

import { clientEventSchema } from '../src/index.ts';

const taskId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('clientEventSchema', () => {
  it('trims the content of a task event', () => {
    expect(clientEventSchema.parse({ type: 'send', taskId, content: '  hi \n' })).toEqual({ type: 'send', taskId, content: 'hi' });
  });

  it.each([
    ['blank content', { type: 'send', taskId, content: '   ' }],
    ['a task id that is not a UUID', { type: 'subscribe', taskId: '1' }],
    ['an unknown type', { type: 'shout', taskId }],
    ['an unknown field', { type: 'subscribe', taskId, admin: true }]
  ])('rejects %s', (_case, event) => {
    expect(clientEventSchema.safeParse(event).success).toBe(false);
  });
});
