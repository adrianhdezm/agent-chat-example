import { ChatList } from '~/components/chat-list';
import { ChatWindow } from '~/components/chat-window';
import { ChatsProvider } from '~/contexts/chats-provider';
import { ConversationProvider } from '~/contexts/conversation-provider';

export function App() {
  return (
    <ChatsProvider>
      <ConversationProvider>
        <div className="flex h-dvh">
          <div className="w-64 shrink-0">
            <ChatList />
          </div>
          <ChatWindow />
        </div>
      </ConversationProvider>
    </ChatsProvider>
  );
}
