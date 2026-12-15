import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThreadStore } from '../../../src/storage/thread-store.ts';

describe('thread-store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('titles an untitled thread from its first user message, shortened', () => {
    const store = new ThreadStore();
    const { id } = store.createThread();

    store.addMessage(id, { role: 'user', content: 'x'.repeat(60) });
    store.addMessage(id, { role: 'user', content: 'second' });

    expect(store.getThread(id)?.title).toBe(`${'x'.repeat(50)}...`);
  });

  it('keeps a title that was given', () => {
    const store = new ThreadStore();
    const { id } = store.createThread('Plans');

    store.addMessage(id, { role: 'user', content: 'hello' });

    expect(store.getThread(id)?.title).toBe('Plans');
  });

  it('lists the most recently active thread first', () => {
    // Arrange
    const store = new ThreadStore();
    const first = store.createThread('first');
    vi.advanceTimersByTime(1000);
    store.createThread('second');
    vi.advanceTimersByTime(1000);

    // Act
    store.addMessage(first.id, { role: 'user', content: 'hello' });

    // Assert
    expect(store.listThreads().map(({ title }) => title)).toEqual(['first', 'second']);
  });
});
