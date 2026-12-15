import type { Thread } from '@agent-chat/shared';

import { useConversation } from '~/contexts/conversation-context';
import { useThreads } from '~/contexts/threads-context';
import { cn } from '~/lib/utils';

function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { remove } = useThreads();
  const { conversation, open } = useConversation();
  const isOpen = thread.id === conversation.threadId;

  const handleDelete = async (): Promise<void> => {
    const isDeleted = await remove(thread.id);
    if (isDeleted && isOpen) {
      open(null);
    }
  };

  return (
    <li className={cn('group flex items-center rounded-lg transition-colors hover:bg-sidebar-accent/60', isOpen && 'bg-sidebar-accent')}>
      <button
        type="button"
        aria-current={isOpen ? 'true' : undefined}
        onClick={() => {
          open(thread.id);
        }}
        className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm"
      >
        {thread.title}
      </button>
      <button
        type="button"
        aria-label={`Delete ${thread.title}`}
        onClick={() => void handleDelete()}
        className="mr-1 rounded px-2 py-1 text-sidebar-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-sidebar-foreground focus-visible:opacity-100"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}

export function ThreadList() {
  const { threads, error, create } = useThreads();
  const { open } = useConversation();

  const handleCreate = async (): Promise<void> => {
    const thread = await create();
    if (thread) {
      open(thread.id);
    }
  };

  return (
    <nav aria-label="Threads" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border p-4">
        <button
          type="button"
          onClick={() => void handleCreate()}
          className="w-full rounded-lg bg-sidebar-accent px-4 py-2 transition-opacity hover:opacity-80"
        >
          <span aria-hidden="true">+ </span>New Thread
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="border-b border-sidebar-border p-4 text-sm">
          {error}
        </p>
      )}

      {threads.length === 0 ? (
        <div className="flex-1 p-4 text-center text-sidebar-muted-foreground">
          <p className="text-sm">No threads yet</p>
          <p className="mt-1 text-xs">Click &quot;New Thread&quot; to start</p>
        </div>
      ) : (
        <ul className="flex-1 space-y-1 overflow-y-auto p-2">
          {threads.map((thread) => (
            <ThreadListItem key={thread.id} thread={thread} />
          ))}
        </ul>
      )}

      <p className="border-t border-sidebar-border p-4 text-center text-xs text-sidebar-muted-foreground">Simple Threads App</p>
    </nav>
  );
}
