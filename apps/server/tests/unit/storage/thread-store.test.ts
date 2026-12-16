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

  it.each(['Plans', 'New Thread'])('keeps the title "%s" when it was given', (title) => {
    const store = new ThreadStore();
    const { id } = store.createThread(title);

    store.addMessage(id, { role: 'user', content: 'hello' });

    expect(store.getThread(id)?.title).toBe(title);
  });

  it('titles a thread only once, also when the first message reads like the default title', () => {
    const store = new ThreadStore();
    const { id } = store.createThread();

    store.addMessage(id, { role: 'user', content: 'New Thread' });
    store.addMessage(id, { role: 'user', content: 'second' });

    expect(store.getThread(id)?.title).toBe('New Thread');
  });

  it('keeps each turn after the message it ended on, and their tokens as those of the thread', () => {
    // Arrange
    const store = new ThreadStore();
    const { id } = store.createThread();
    const turn = { outcome: 'completed', durationMs: 1000, inputTokens: 100, cachedInputTokens: 40, outputTokens: 5 } as const;

    // Act
    const first = store.addMessage(id, { role: 'user', content: 'one' });
    store.addTurn(id, { ...turn, outcome: 'stopped' });
    const second = store.addMessage(id, { role: 'user', content: 'two' });
    store.addTurn(id, turn);

    // Assert
    expect(store.getTurns(id)).toEqual([
      { ...turn, outcome: 'stopped', lastMessageId: first.id },
      { ...turn, lastMessageId: second.id }
    ]);
    expect(store.getThread(id)?.usage).toEqual({ inputTokens: 200, cachedInputTokens: 80, outputTokens: 10 });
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
