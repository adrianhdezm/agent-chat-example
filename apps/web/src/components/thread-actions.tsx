import { BotIcon, GraduationCapIcon, PlugIcon, PlusIcon, SearchIcon } from 'lucide-react';

import { PageLink } from '~/components/page-link';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '~/components/ui/sidebar';
import { type Shortcut, ariaShortcut, shortcutLabel } from '~/hooks/use-shortcut';
import { cn } from '~/lib/utils';
import { AGENTS_PATH, MCP_SERVERS_PATH, SKILLS_PATH } from '~/paths';

export const NEW_THREAD: Shortcut = { key: 'O', withShift: true };
export const SEARCH: Shortcut = { key: 'K', withShift: false };

/** The keys that do the same as the row, while the pointer is on it. */
function ShortcutHint({ shortcut, className }: { readonly shortcut: Shortcut; readonly className?: string }) {
  return (
    <kbd
      aria-hidden="true"
      className={cn(
        'pointer-events-none font-sans text-xs tracking-widest text-muted-foreground opacity-0 group-hover/menu-item:opacity-100 pointer-coarse:hidden',
        className
      )}
    >
      {shortcutLabel(shortcut)}
    </kbd>
  );
}

interface ThreadActionsProps {
  readonly onSearch: () => void;
  readonly onCreate: () => void;
  /** Called when a row leads to another page. */
  readonly onLeave: () => void;
}

/** What can be done from the sidebar: start a thread, search for one, or go to the agents they can be with, the skills and the MCP servers. */
export function ThreadActions({ onSearch, onCreate, onLeave }: ThreadActionsProps) {
  return (
    <SidebarMenu className="gap-0.5">
      <SidebarMenuItem>
        <SidebarMenuButton type="button" aria-label="New Thread" aria-keyshortcuts={ariaShortcut(NEW_THREAD)} onClick={onCreate}>
          <PlusIcon />
          <span>New</span>
          <ShortcutHint shortcut={NEW_THREAD} className="ml-auto group-focus-visible/menu-button:opacity-100" />
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton type="button" aria-keyshortcuts={ariaShortcut(SEARCH)} aria-haspopup="dialog" onClick={onSearch}>
          <SearchIcon />
          <span>Search</span>
          <ShortcutHint shortcut={SEARCH} className="ml-auto group-focus-visible/menu-button:opacity-100" />
        </SidebarMenuButton>
      </SidebarMenuItem>
      <PageLink path={AGENTS_PATH} onLeave={onLeave}>
        <BotIcon />
        <span>Agents</span>
      </PageLink>
      <PageLink path={SKILLS_PATH} onLeave={onLeave}>
        <GraduationCapIcon />
        <span>Skills</span>
      </PageLink>
      <PageLink path={MCP_SERVERS_PATH} onLeave={onLeave}>
        <PlugIcon />
        <span>MCP servers</span>
      </PageLink>
    </SidebarMenu>
  );
}
