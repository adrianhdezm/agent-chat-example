import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { type Conversation, hasRunningTool } from '~/lib/conversation';
import { cn } from '~/lib/utils';

interface ChatWindowProps {
  readonly title: string;
  readonly conversation: Conversation;
  readonly isConnected: boolean;
  readonly onSend: (content: string) => void;
  readonly onStop: () => void;
}

export function ChatWindow({ title, conversation, isConnected, onSend, onStop }: ChatWindowProps) {
  if (conversation.chatId === null) {
    return (
      <main className="flex flex-1 items-center justify-center p-4 text-center text-muted-foreground">
        <div>
          <h1 className="text-lg">Welcome to Simple Chat</h1>
          <p className="mt-2 text-sm">Select a chat or create a new one to get started</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <h1 className="truncate font-semibold">{title}</h1>
        <p role="status" className={cn('shrink-0 text-xs', isConnected ? 'text-success' : 'text-destructive')}>
          {isConnected ? '● Connected' : '○ Disconnected'}
        </p>
      </header>
      <MessageList conversation={conversation} />
      <MessageComposer
        key={conversation.chatId}
        isConnected={isConnected}
        isReplying={conversation.isRunning}
        canSend={isConnected && !conversation.isLoading && !conversation.isRunning}
        canStop={isConnected && (conversation.isRunning || hasRunningTool(conversation))}
        onSend={onSend}
        onStop={onStop}
      />
    </main>
  );
}
