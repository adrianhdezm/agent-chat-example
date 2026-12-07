import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TaskStore } from '../../../src/task/task-store.ts';

describe('task-store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('titles an untitled task from its first user message, shortened', () => {
    const store = new TaskStore();
    const { id } = store.createTask();

    store.addMessage(id, { role: 'user', content: 'x'.repeat(60) });
    store.addMessage(id, { role: 'user', content: 'second' });

    expect(store.getTask(id)?.title).toBe(`${'x'.repeat(50)}...`);
  });

  it('keeps a title that was given', () => {
    const store = new TaskStore();
    const { id } = store.createTask('Plans');

    store.addMessage(id, { role: 'user', content: 'hello' });

    expect(store.getTask(id)?.title).toBe('Plans');
  });

  it('lists the most recently active task first', () => {
    // Arrange
    const store = new TaskStore();
    const first = store.createTask('first');
    vi.advanceTimersByTime(1000);
    store.createTask('second');
    vi.advanceTimersByTime(1000);

    // Act
    store.addMessage(first.id, { role: 'user', content: 'hello' });

    // Assert
    expect(store.listTasks().map(({ title }) => title)).toEqual(['first', 'second']);
  });
});
