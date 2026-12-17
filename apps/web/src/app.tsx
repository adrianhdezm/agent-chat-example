import { Outlet } from 'react-router';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider } from '~/components/ui/sidebar';
import { Toaster } from '~/components/ui/toast';
import { AgentListProvider } from '~/contexts/agent-list-provider';
import { EnvironmentListProvider } from '~/contexts/environment-list-provider';
import { OpenThreadProvider } from '~/contexts/open-thread-provider';
import { ThreadListProvider } from '~/contexts/thread-list-provider';

/** What every page has around it: the sidebar, and the state the pages share. */
export function App() {
  // The sidebar writes this cookie when it is opened or closed, and leaves reading it to the app.
  const isSidebarClosed = document.cookie.includes('sidebar_state=false');

  return (
    <ThreadListProvider>
      <AgentListProvider>
        <EnvironmentListProvider>
          <OpenThreadProvider>
            <SidebarProvider defaultOpen={!isSidebarClosed} className="h-dvh">
              <ThreadSidebar />
              <Outlet />
            </SidebarProvider>
            <Toaster />
          </OpenThreadProvider>
        </EnvironmentListProvider>
      </AgentListProvider>
    </ThreadListProvider>
  );
}
