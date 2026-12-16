import { AgentsDialog } from '~/components/agents-dialog';
import { ThreadSidebar } from '~/components/thread-sidebar';
import { ThreadWindow } from '~/components/thread-window';
import { SidebarProvider } from '~/components/ui/sidebar';
import { AgentListProvider } from '~/contexts/agent-list-provider';
import { OpenThreadProvider } from '~/contexts/open-thread-provider';
import { ThreadListProvider } from '~/contexts/thread-list-provider';

export function App() {
  // The sidebar writes this cookie when it is opened or closed, and leaves reading it to the app.
  const isSidebarClosed = document.cookie.includes('sidebar_state=false');

  return (
    <ThreadListProvider>
      <AgentListProvider>
        <OpenThreadProvider>
          <SidebarProvider defaultOpen={!isSidebarClosed} className="h-dvh">
            <ThreadSidebar />
            <ThreadWindow />
            <AgentsDialog />
          </SidebarProvider>
        </OpenThreadProvider>
      </AgentListProvider>
    </ThreadListProvider>
  );
}
