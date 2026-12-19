import type { ReactNode } from 'react';

import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar';

/** What `MainLayout` puts around a page, without its state or its sidebar: a page test draws the page at the size it has in the app. */
export function PageFrame({ children }: { readonly children: ReactNode }) {
  return (
    <SidebarProvider>
      <SidebarInset className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}
