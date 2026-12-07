import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatStore } from '../../../src/chat/chat-store.ts';

describe('chat-store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('titles an untitled chat from its first user message, shortened', () => {
    const store = new ChatStore();
    const { id } = store.createChat();

    store.addMessage(id, { role: 'user', content: 'x'.repeat(60) });
    store.addMessage(id, { role: 'user', content: 'second' });

    expect(store.getChat(id)?.title).toBe(`${'x'.repeat(50)}...`);
  });

  it('keeps a title that was given', () => {
    const store = new ChatStore();
    const { id } = store.createChat('Plans');

    store.addMessage(id, { role: 'user', content: 'hello' });

    expect(store.getChat(id)?.title).toBe('Plans');
  });

  it('lists the most recently active chat first', () => {
    // Arrange
    const store = new ChatStore();
    const first = store.createChat('first');
    vi.advanceTimersByTime(1000);
    store.createChat('second');
    vi.advanceTimersByTime(1000);

    // Act
    store.addMessage(first.id, { role: 'user', content: 'hello' });

    // Assert
    expect(store.listChats().map(({ title }) => title)).toEqual(['first', 'second']);
  });
});
