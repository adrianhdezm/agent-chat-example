import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Task } from '@agent-chat/shared';

import { TaskList } from '~/components/task-list';
import { noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

const task = (id: string, title: string): Task => ({ id, title, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const tasks = [task('a', 'Plans'), task('b', 'Notes')];

describe('task-list', () => {
  it('opens the task it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts tasks={{ create: () => Promise.resolve(task('c', 'New Task')) }} open={{ open }}>
        <TaskList />
      </StubContexts>
    );

    await page.getByRole('button', { name: 'New Task' }).click();

    await expect.poll(() => open.mock.calls).toEqual([['c']]);
  });

  it.each([
    ['closes the open task once it is deleted', 'Delete Plans', true, [[null]]],
    ['leaves the open task alone when another is deleted', 'Delete Notes', true, []],
    ['keeps the open task when deleting it fails', 'Delete Plans', false, []]
  ])('%s', async (_case, button, isDeleted, opened) => {
    // Arrange
    const open = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted));
    await render(
      <StubContexts tasks={{ tasks, remove }} open={{ open, conversation: { ...noConversation, taskId: 'a' } }}>
        <TaskList />
      </StubContexts>
    );

    // Act
    await page.getByRole('button', { name: button }).click();

    // Assert
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await Promise.resolve();
    expect(open.mock.calls).toEqual(opened);
  });
});
