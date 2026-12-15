import { ThreadList } from '~/components/thread-list';
import { ThreadWindow } from '~/components/thread-window';
import { SidebarProvider } from '~/components/ui/sidebar';
import { ConversationProvider } from '~/contexts/conversation-provider';
import { ThreadsProvider } from '~/contexts/threads-provider';

export function App() {
  // The sidebar writes this cookie when it is opened or closed, and leaves reading it to the app.
  const isSidebarClosed = document.cookie.includes('sidebar_state=false');

  return (
    <ThreadsProvider>
      <ConversationProvider>
        <SidebarProvider defaultOpen={!isSidebarClosed} className="h-dvh">
          <ThreadList />
          <ThreadWindow />
        </SidebarProvider>
      </ConversationProvider>
    </ThreadsProvider>
  );
}
