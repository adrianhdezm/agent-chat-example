import { ThreadSidebar } from '~/components/thread-sidebar';
import { ThreadWindow } from '~/components/thread-window';
import { SidebarProvider } from '~/components/ui/sidebar';
import { OpenThreadProvider } from '~/contexts/open-thread-provider';
import { ThreadListProvider } from '~/contexts/thread-list-provider';

export function App() {
  // The sidebar writes this cookie when it is opened or closed, and leaves reading it to the app.
  const isSidebarClosed = document.cookie.includes('sidebar_state=false');

  return (
    <ThreadListProvider>
      <OpenThreadProvider>
        <SidebarProvider defaultOpen={!isSidebarClosed} className="h-dvh">
          <ThreadSidebar />
          <ThreadWindow />
        </SidebarProvider>
      </OpenThreadProvider>
    </ThreadListProvider>
  );
}
