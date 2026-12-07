import { createContext, useContext } from 'react';

import type { Task } from '@agent-chat/shared';

import type { TaskListState } from '~/lib/task-list';

export interface Tasks extends TaskListState {
  readonly refresh: () => Promise<void>;
  /** The new task, or undefined when it could not be created. */
  readonly create: () => Promise<Task | undefined>;
  /** Whether the task was deleted. */
  readonly remove: (taskId: string) => Promise<boolean>;
}

export const TasksContext = createContext<Tasks | null>(null);

/** The task list, from the nearest `TasksProvider`. */
export function useTasks(): Tasks {
  const tasks = useContext(TasksContext);
  if (!tasks) {
    throw new Error('useTasks needs a TasksProvider above it');
  }
  return tasks;
}
