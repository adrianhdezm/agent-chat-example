import { ThreadList } from '~/components/thread-list';
import { ThreadWindow } from '~/components/thread-window';
import { ConversationProvider } from '~/contexts/conversation-provider';
import { ThreadsProvider } from '~/contexts/threads-provider';

export function App() {
  return (
    <ThreadsProvider>
      <ConversationProvider>
        <div className="flex h-dvh">
          <div className="w-64 shrink-0">
            <ThreadList />
          </div>
          <ThreadWindow />
        </div>
      </ConversationProvider>
    </ThreadsProvider>
  );
}
