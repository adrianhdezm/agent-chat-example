import { describe, expect, it } from 'vitest';

import { AsyncQueue } from '../../../src/helpers/async-queue.helper.ts';

describe('async-queue.helper', () => {
  it('yields what was pushed before and while reading, then ends when closed', async () => {
    // Arrange
    const queue = new AsyncQueue<number>();
    const read: number[] = [];
    queue.push(1);
    queue.push(2);

    // Act
    const reading = (async () => {
      for await (const item of queue) {
        read.push(item);
      }
    })();
    await Promise.resolve();
    queue.push(3);
    queue.close();
    await reading;

    // Assert
    expect(read).toEqual([1, 2, 3]);
  });
});
