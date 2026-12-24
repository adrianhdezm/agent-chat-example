import { BotIcon, GraduationCapIcon, KeyRoundIcon, PlugIcon, PlusIcon, SearchIcon } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Link, useMatch } from 'react-router';

import { SidebarInput, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '~/components/ui/sidebar';
import { type Shortcut, ariaShortcut, shortcutLabel } from '~/hooks/use-shortcut';
import { cn } from '~/lib/utils';
import { ACCESS_TOKENS_PATH, AGENTS_PATH, MCP_SERVERS_PATH, SKILLS_PATH } from '~/paths';

export const NEW_THREAD: Shortcut = { key: 'O', withShift: true };
export const SEARCH_THREADS: Shortcut = { key: 'K', withShift: false };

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

interface PageLinkProps {
  readonly path: string;
  readonly onLeave: () => void;
  readonly children: ReactNode;
}

/** A row that leads to a page, and shows when the page or one below it is open. */
function PageLink({ path, onLeave, children }: PageLinkProps) {
  const isOpen = useMatch(`${path}/*`) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton render={<Link to={path} />} isActive={isOpen} aria-current={isOpen ? 'page' : undefined} onClick={onLeave}>
        {children}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

interface ThreadActionsProps {
  readonly query: string;
  readonly searchRef: Ref<HTMLInputElement>;
  readonly onSearch: (query: string) => void;
  readonly onCreate: () => void;
  /** Called when a row leads to another page. */
  readonly onLeave: () => void;
}

/** What can be done from the sidebar: start a thread, search them by title, or go to the agents they can be with, the skills, the MCP servers and the tokens. */
export function ThreadActions({ query, searchRef, onSearch, onCreate, onLeave }: ThreadActionsProps) {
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
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-2 left-2 size-4" />
        <SidebarInput
          ref={searchRef}
          type="search"
          name="thread-search"
          aria-label="Search threads"
          aria-keyshortcuts={ariaShortcut(SEARCH_THREADS)}
          autoComplete="off"
          placeholder="Search"
          value={query}
          onChange={(event) => {
            onSearch(event.target.value);
          }}
          className="peer rounded-md border-transparent bg-transparent pl-[calc(2rem-1px)] placeholder:text-sidebar-foreground hover:bg-sidebar-accent focus-visible:bg-sidebar-accent focus-visible:ring-0 focus-visible:placeholder:text-muted-foreground dark:bg-transparent dark:hover:bg-sidebar-accent dark:focus-visible:bg-sidebar-accent"
        />
        {/* With a text, the button that clears it is here. */}
        {query === '' && <ShortcutHint shortcut={SEARCH_THREADS} className="absolute top-2 right-2 peer-focus:hidden" />}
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
      <PageLink path={ACCESS_TOKENS_PATH} onLeave={onLeave}>
        <KeyRoundIcon />
        <span>Tokens</span>
      </PageLink>
    </SidebarMenu>
  );
}
