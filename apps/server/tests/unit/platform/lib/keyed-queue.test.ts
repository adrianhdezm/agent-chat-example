import { describe, expect, it } from 'vitest';

import { KeyedQueue } from '../../../../src/platform/lib/keyed-queue.ts';

describe('keyed-queue', () => {
  it('runs the work of a key in turn, also after some that failed, and that of another at once', async () => {
    // Arrange
    const queue = new KeyedQueue();
    const { promise: held, reject: fail } = Promise.withResolvers<never>();
    const ran: string[] = [];

    // Act and assert
    const first = queue.run('a', () => held);
    const second = queue.run('a', () => Promise.resolve(ran.push('a')));
    await queue.run('b', () => Promise.resolve(ran.push('b')));
    expect(ran).toEqual(['b']);

    fail(new Error('refused'));
    await expect(first).rejects.toThrow('refused');
    await second;
    expect(ran).toEqual(['b', 'a']);
  });
});
