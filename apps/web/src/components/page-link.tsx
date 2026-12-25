import type { ReactNode } from 'react';
import { Link, useMatch } from 'react-router';

import { SidebarMenuButton, SidebarMenuItem } from '~/components/ui/sidebar';

interface PageLinkProps {
  readonly path: string;
  /** Called when the row leads to its page. */
  readonly onLeave: () => void;
  readonly children: ReactNode;
}

/** A row of the sidebar that leads to a page, and shows when the page or one below it is open. */
export function PageLink({ path, onLeave, children }: PageLinkProps) {
  const isOpen = useMatch(`${path}/*`) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton render={<Link to={path} />} isActive={isOpen} aria-current={isOpen ? 'page' : undefined} onClick={onLeave}>
        {children}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
