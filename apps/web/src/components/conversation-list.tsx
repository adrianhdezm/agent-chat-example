import type { Conversation } from '@agent-chat/shared';

import { useConversations } from '~/contexts/conversations-context';
import { useOpenConversation } from '~/contexts/open-conversation-context';
import { cn } from '~/lib/utils';

function ConversationListItem({ conversation }: { readonly conversation: Conversation }) {
  const { remove } = useConversations();
  const { view, open } = useOpenConversation();
  const isOpen = conversation.id === view.conversationId;

  const handleDelete = async (): Promise<void> => {
    const isDeleted = await remove(conversation.id);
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
          open(conversation.id);
        }}
        className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm"
      >
        {conversation.title}
      </button>
      <button
        type="button"
        aria-label={`Delete ${conversation.title}`}
        onClick={() => void handleDelete()}
        className="mr-1 rounded px-2 py-1 text-sidebar-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-sidebar-foreground focus-visible:opacity-100"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}

export function ConversationList() {
  const { conversations, error, create } = useConversations();
  const { open } = useOpenConversation();

  const handleCreate = async (): Promise<void> => {
    const conversation = await create();
    if (conversation) {
      open(conversation.id);
    }
  };

  return (
    <nav aria-label="Conversations" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border p-4">
        <button
          type="button"
          onClick={() => void handleCreate()}
          className="w-full rounded-lg bg-sidebar-accent px-4 py-2 transition-opacity hover:opacity-80"
        >
          <span aria-hidden="true">+ </span>New Conversation
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="border-b border-sidebar-border p-4 text-sm">
          {error}
        </p>
      )}

      {conversations.length === 0 ? (
        <div className="flex-1 p-4 text-center text-sidebar-muted-foreground">
          <p className="text-sm">No conversations yet</p>
          <p className="mt-1 text-xs">Click &quot;New Conversation&quot; to start</p>
        </div>
      ) : (
        <ul className="flex-1 space-y-1 overflow-y-auto p-2">
          {conversations.map((conversation) => (
            <ConversationListItem key={conversation.id} conversation={conversation} />
          ))}
        </ul>
      )}

      <p className="border-t border-sidebar-border p-4 text-center text-xs text-sidebar-muted-foreground">Simple Conversations App</p>
    </nav>
  );
}
