import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConversationStore } from '../../../src/conversation/conversation-store.ts';

describe('conversation-store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('titles an untitled conversation from its first user message, shortened', () => {
    const store = new ConversationStore();
    const { id } = store.createConversation();

    store.addMessage(id, { role: 'user', content: 'x'.repeat(60) });
    store.addMessage(id, { role: 'user', content: 'second' });

    expect(store.getConversation(id)?.title).toBe(`${'x'.repeat(50)}...`);
  });

  it('keeps a title that was given', () => {
    const store = new ConversationStore();
    const { id } = store.createConversation('Plans');

    store.addMessage(id, { role: 'user', content: 'hello' });

    expect(store.getConversation(id)?.title).toBe('Plans');
  });

  it('lists the most recently active conversation first', () => {
    // Arrange
    const store = new ConversationStore();
    const first = store.createConversation('first');
    vi.advanceTimersByTime(1000);
    store.createConversation('second');
    vi.advanceTimersByTime(1000);

    // Act
    store.addMessage(first.id, { role: 'user', content: 'hello' });

    // Assert
    expect(store.listConversations().map(({ title }) => title)).toEqual(['first', 'second']);
  });
});
