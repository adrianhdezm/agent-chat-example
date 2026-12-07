import { describe, expect, it } from 'vitest';

import type { Task } from '@agent-chat/shared';

import { type TaskListAction, type TaskListState, taskListReducer } from '~/lib/task-list';

const task = (id: string): Task => ({ id, title: id, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const failed: TaskListState = { tasks: [task('a'), task('b')], error: 'Could not load the tasks' };

describe('task-list', () => {
  it.each<[string, TaskListAction, string[]]>([
    ['replaces the tasks with those loaded', { type: 'loaded', tasks: [task('c')] }, ['c']],
    ['puts a new task first', { type: 'created', task: task('c') }, ['c', 'a', 'b']],
    ['drops a deleted task', { type: 'deleted', taskId: 'a' }, ['b']]
  ])('%s, and clears the last error', (_case, action, ids) => {
    const state = taskListReducer(failed, action);

    expect(state.tasks.map(({ id }) => id)).toEqual(ids);
    expect(state.error).toBeNull();
  });

  it('keeps the tasks when a request fails', () => {
    const state = taskListReducer({ ...failed, error: null }, { type: 'failed', error: 'No' });

    expect(state).toEqual({ ...failed, error: 'No' });
  });
});
