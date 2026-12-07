import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import { TasksContext } from '~/contexts/tasks-context';
import * as api from '~/lib/api';
import { emptyTaskList, taskListReducer } from '~/lib/task-list';

/** Holds the task list and the requests that change it. */
export function TasksProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(taskListReducer, emptyTaskList);

  const fail = useCallback((error: string, cause: unknown) => {
    console.error(error, cause);
    dispatch({ type: 'failed', error });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const tasks = await api.fetchTasks();
      dispatch({ type: 'loaded', tasks });
    } catch (err) {
      fail('Could not load the tasks', err);
    }
  }, [fail]);

  const create = useCallback(async () => {
    try {
      const task = await api.createTask();
      dispatch({ type: 'created', task });
      return task;
    } catch (err) {
      fail('Could not create a task', err);
      return undefined;
    }
  }, [fail]);

  const remove = useCallback(
    async (taskId: string) => {
      try {
        await api.deleteTask(taskId);
        dispatch({ type: 'deleted', taskId });
        return true;
      } catch (err) {
        fail('Could not delete the task', err);
        return false;
      }
    },
    [fail]
  );

  const value = useMemo(() => ({ ...state, refresh, create, remove }), [state, refresh, create, remove]);

  return <TasksContext value={value}>{children}</TasksContext>;
}
