import type { Chat } from '@agent-chat/shared';

import { cn } from '~/lib/utils';

interface ChatListProps {
  readonly chats: readonly Chat[];
  readonly selectedChatId: string | null;
  readonly error: string | null;
  readonly onSelect: (chatId: string) => void;
  readonly onCreate: () => void;
  readonly onDelete: (chatId: string) => void;
}

export function ChatList({ chats, selectedChatId, error, onSelect, onCreate, onDelete }: ChatListProps) {
  return (
    <nav aria-label="Chats" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border p-4">
        <button
          type="button"
          onClick={onCreate}
          className="w-full rounded-lg bg-sidebar-accent px-4 py-2 transition-opacity hover:opacity-80"
        >
          <span aria-hidden="true">+ </span>New Chat
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="border-b border-sidebar-border p-4 text-sm">
          {error}
        </p>
      )}

      {chats.length === 0 ? (
        <div className="flex-1 p-4 text-center text-sidebar-muted-foreground">
          <p className="text-sm">No chats yet</p>
          <p className="mt-1 text-xs">Click &quot;New Chat&quot; to start</p>
        </div>
      ) : (
        <ul className="flex-1 space-y-1 overflow-y-auto p-2">
          {chats.map((chat) => (
            <li
              key={chat.id}
              className={cn(
                'group flex items-center rounded-lg transition-colors hover:bg-sidebar-accent/60',
                chat.id === selectedChatId && 'bg-sidebar-accent'
              )}
            >
              <button
                type="button"
                aria-current={chat.id === selectedChatId ? 'true' : undefined}
                onClick={() => {
                  onSelect(chat.id);
                }}
                className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm"
              >
                {chat.title}
              </button>
              <button
                type="button"
                aria-label={`Delete ${chat.title}`}
                onClick={() => {
                  onDelete(chat.id);
                }}
                className="mr-1 rounded px-2 py-1 text-sidebar-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-sidebar-foreground focus-visible:opacity-100"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="border-t border-sidebar-border p-4 text-center text-xs text-sidebar-muted-foreground">Simple Chat App</p>
    </nav>
  );
}
