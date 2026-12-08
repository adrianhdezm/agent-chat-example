import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { useConversations } from '~/contexts/conversations-context';
import { useOpenConversation } from '~/contexts/open-conversation-context';
import { cn } from '~/lib/utils';

export function ConversationWindow() {
  const { conversations } = useConversations();
  const { view, isConnected } = useOpenConversation();
  const { conversationId } = view;

  if (conversationId === null) {
    return (
      <main className="flex flex-1 items-center justify-center p-4 text-center text-muted-foreground">
        <div>
          <h1 className="text-lg">Welcome to Simple Conversations</h1>
          <p className="mt-2 text-sm">Select a conversation or create a new one to get started</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <h1 className="truncate font-semibold">{conversations.find(({ id }) => id === conversationId)?.title ?? 'Conversation'}</h1>
        <p role="status" className={cn('shrink-0 text-xs', isConnected ? 'text-success' : 'text-destructive')}>
          {isConnected ? '● Connected' : '○ Disconnected'}
        </p>
      </header>
      <MessageList />
      {/* Keyed, so a draft does not follow the reader into another conversation. */}
      <MessageComposer key={conversationId} />
    </main>
  );
}
