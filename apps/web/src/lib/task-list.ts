import type { Task } from '@agent-chat/shared';

/** The tasks as the sidebar shows them, and why the last request about them failed. */
export interface TaskListState {
  readonly tasks: readonly Task[];
  readonly error: string | null;
}

export type TaskListAction =
  | { readonly type: 'loaded'; readonly tasks: readonly Task[] }
  | { readonly type: 'created'; readonly task: Task }
  | { readonly type: 'deleted'; readonly taskId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyTaskList: TaskListState = { tasks: [], error: null };

/** A request that fails leaves the tasks as they were; the next that succeeds clears the error. */
export function taskListReducer(state: TaskListState, action: TaskListAction): TaskListState {
  switch (action.type) {
    case 'loaded':
      return { tasks: action.tasks, error: null };
    case 'created':
      return { tasks: [action.task, ...state.tasks], error: null };
    case 'deleted':
      return { tasks: state.tasks.filter(({ id }) => id !== action.taskId), error: null };
    case 'failed':
      return { ...state, error: action.error };
  }
}
