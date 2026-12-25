import { useReducer } from 'react';
import { useNavigate } from 'react-router';

import { LoadError } from '~/components/load-error';
import { ProjectList } from '~/components/project-list';
import { SettingsLink } from '~/components/settings-link';
import { NEW_THREAD, SEARCH_THREADS, ThreadActions } from '~/components/thread-actions';
import { ThreadList } from '~/components/thread-list';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar } from '~/components/ui/sidebar';
import { useShortcut } from '~/hooks/use-shortcut';
import { useSidebarSearch } from '~/hooks/use-sidebar-search';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isNothingSetUp } from '~/state/agent-list/agent-list.selectors';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { useProjectListActions } from '~/state/project-list/project-list.context';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { searchThreads } from '~/state/thread-list/thread-list.selectors';

type QueryAction = { readonly type: 'edited'; readonly query: string } | { readonly type: 'cleared' };

function queryReducer(_query: string, action: QueryAction): string {
  return action.type === 'edited' ? action.query : '';
}

/**
 * The sidebar: the projects with their threads, the threads outside any, a search over all of them, the button that starts one, and the settings
 * at the bottom. Only the threads scroll. On
 * a phone it lies over the open thread until one is opened.
 */
export function ThreadSidebar() {
  const { threads, error } = useThreadList();
  const { refresh, create } = useThreadListActions();
  const { harnesses } = useAgentList();
  const navigate = useNavigate();
  const { fold } = useProjectListActions();
  const { open } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const [query, dispatch] = useReducer(queryReducer, '');
  const isSearching = query.trim() !== '' && threads.length > 0;
  const found = searchThreads(threads, query);

  const handleCreate = async (projectId?: string): Promise<void> => {
    // A thread could not be used: the start page says what to set up first.
    if (isNothingSetUp(harnesses)) {
      void navigate('/');
      setOpenMobile(false);
      return;
    }
    const result = await create(projectId);
    if (result.ok) {
      if (projectId !== undefined) {
        fold(projectId, false);
      }
      open(result.value.id);
      setOpenMobile(false);
      // The new thread would not match it, and be missing from the list.
      dispatch({ type: 'cleared' });
    }
  };

  const handleLeave = (): void => {
    setOpenMobile(false);
  };

  const { attach, focus } = useSidebarSearch();

  // Here and not in the actions, which are not there while the sidebar is closed on a phone.
  useShortcut(NEW_THREAD, () => void handleCreate());
  useShortcut(SEARCH_THREADS, focus);

  return (
    <Sidebar>
      <SidebarHeader>
        <p className="flex h-8 items-center gap-2 px-2 text-sm font-semibold">
          <img src="/icon.svg" alt="" className="size-5" />
          Cortex
        </p>
        <ThreadActions
          query={query}
          searchRef={attach}
          onSearch={(text) => {
            dispatch({ type: 'edited', query: text });
          }}
          onCreate={() => void handleCreate()}
          onLeave={handleLeave}
        />
        {error !== null && <LoadError error={error} onRetry={refresh} />}
      </SidebarHeader>
      <SidebarContent>
        <ProjectList found={found} isSearching={isSearching} onCreate={(projectId) => void handleCreate(projectId)} />
        <ThreadList found={found} isSearching={isSearching} />
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SettingsLink onLeave={handleLeave} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
