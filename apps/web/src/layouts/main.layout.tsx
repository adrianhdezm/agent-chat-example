import { Outlet } from 'react-router';

import { ThreadAlerts } from '~/components/thread-alerts';
import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar';
import { Toaster } from '~/components/ui/toast';
import { useStrayFileDrop } from '~/hooks/use-stray-file-drop';
import { AppStateProvider } from '~/state/app-state.provider';

/**
 * What every page has around it: the state the pages share, the sidebar, what tells of an agent that finished, and the frame a page is drawn in. It is the parent route of the
 * pages, so it stays mounted from one to the next, and only the `Outlet` changes.
 */
export function MainLayout() {
  useStrayFileDrop();
  // The sidebar writes this cookie when it is opened or closed, and leaves reading it to the app.
  const isSidebarClosed = document.cookie.includes('sidebar_state=false');

  return (
    <AppStateProvider>
      <SidebarProvider defaultOpen={!isSidebarClosed} className="h-dvh">
        <ThreadSidebar />
        <SidebarInset className="min-w-0">
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
      <ThreadAlerts />
      <Toaster />
    </AppStateProvider>
  );
}
