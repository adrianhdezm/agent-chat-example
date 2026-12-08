import { ConversationList } from '~/components/conversation-list';
import { ConversationWindow } from '~/components/conversation-window';
import { ConversationsProvider } from '~/contexts/conversations-provider';
import { OpenConversationProvider } from '~/contexts/open-conversation-provider';

export function App() {
  return (
    <ConversationsProvider>
      <OpenConversationProvider>
        <div className="flex h-dvh">
          <div className="w-64 shrink-0">
            <ConversationList />
          </div>
          <ConversationWindow />
        </div>
      </OpenConversationProvider>
    </ConversationsProvider>
  );
}
