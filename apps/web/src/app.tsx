import { TaskList } from '~/components/task-list';
import { TaskWindow } from '~/components/task-window';
import { ConversationProvider } from '~/contexts/conversation-provider';
import { TasksProvider } from '~/contexts/tasks-provider';

export function App() {
  return (
    <TasksProvider>
      <ConversationProvider>
        <div className="flex h-dvh">
          <div className="w-64 shrink-0">
            <TaskList />
          </div>
          <TaskWindow />
        </div>
      </ConversationProvider>
    </TasksProvider>
  );
}
