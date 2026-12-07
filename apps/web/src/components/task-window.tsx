import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { useConversation } from '~/contexts/conversation-context';
import { useTasks } from '~/contexts/tasks-context';
import { cn } from '~/lib/utils';

export function TaskWindow() {
  const { tasks } = useTasks();
  const { conversation, isConnected } = useConversation();
  const { taskId } = conversation;

  if (taskId === null) {
    return (
      <main className="flex flex-1 items-center justify-center p-4 text-center text-muted-foreground">
        <div>
          <h1 className="text-lg">Welcome to Simple Tasks</h1>
          <p className="mt-2 text-sm">Select a task or create a new one to get started</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <h1 className="truncate font-semibold">{tasks.find(({ id }) => id === taskId)?.title ?? 'Task'}</h1>
        <p role="status" className={cn('shrink-0 text-xs', isConnected ? 'text-success' : 'text-destructive')}>
          {isConnected ? '● Connected' : '○ Disconnected'}
        </p>
      </header>
      <MessageList />
      {/* Keyed, so a draft does not follow the reader into another task. */}
      <MessageComposer key={taskId} />
    </main>
  );
}
