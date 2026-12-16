import type { ReactNode } from 'react';

import { SidebarTrigger } from '~/components/ui/sidebar';

/** The bar over a page: the sidebar's toggle, and what the page says of itself. */
export function PageHeader({ children }: { readonly children: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <SidebarTrigger />
      {children}
    </header>
  );
}
