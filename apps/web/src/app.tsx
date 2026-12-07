import { ChatList } from '~/components/chat-list';
import { ChatWindow } from '~/components/chat-window';
import { useChats } from '~/hooks/use-chats';
import { useConversation } from '~/hooks/use-conversation';

export function App() {
  const { chats, error, refresh, create, remove } = useChats();
  // The first refresh comes with the socket's `connected` event, and so does one after every reconnect.
  const { conversation, isConnected, open, send, stop } = useConversation(() => void refresh());

  const handleCreate = async (): Promise<void> => {
    const chat = await create();
    if (chat) {
      open(chat.id);
    }
  };

  const handleDelete = async (chatId: string): Promise<void> => {
    if ((await remove(chatId)) && chatId === conversation.chatId) {
      open(null);
    }
  };

  return (
    <div className="flex h-dvh">
      <div className="w-64 shrink-0">
        <ChatList
          chats={chats}
          selectedChatId={conversation.chatId}
          error={error}
          onSelect={open}
          onCreate={() => void handleCreate()}
          onDelete={(chatId) => void handleDelete(chatId)}
        />
      </div>
      <ChatWindow
        title={chats.find(({ id }) => id === conversation.chatId)?.title ?? 'Chat'}
        conversation={conversation}
        isConnected={isConnected}
        onSend={send}
        onStop={stop}
      />
    </div>
  );
}
