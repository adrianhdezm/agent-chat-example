import { useRef } from 'react';

import type { Project, Thread } from '@cortex/protocol';

import { ProjectRow } from '~/components/project-row';
import { ThreadListItem } from '~/components/thread-list-item';
import { Collapsible, CollapsibleContent } from '~/components/ui/collapsible';
import { SidebarMenu } from '~/components/ui/sidebar';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { useProjectList, useProjectListActions } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

interface ProjectListItemProps {
  readonly project: Project;
  /** Those of its threads to show: what the search found, while there is one. */
  readonly shown: readonly Thread[];
  /** Whether they are what a search found, which is shown also in a project that is folded. */
  readonly isSearching: boolean;
  /** Starts a thread in it. */
  readonly onCreate: () => void;
}

/** A project in the sidebar: its row, and under it its threads, unless they are folded away. */
export function ProjectListItem({ project, shown, isSearching, onCreate }: ProjectListItemProps) {
  const { foldedIds } = useProjectList();
  const { remove, fold } = useProjectListActions();
  const { status, threads } = useThreadList();
  const { close } = useOpenThreadActions();
  const itemRef = useRef<HTMLLIElement>(null);
  const own = threadsIn(threads, project.id);
  const isShown = isSearching || !foldedIds.includes(project.id);

  const handleDelete = async (): Promise<void> => {
    // Found while the row is still there.
    const neighbour = itemRef.current?.nextElementSibling ?? itemRef.current?.previousElementSibling;
    const result = await remove(project.id);
    if (result.ok) {
      // The focus would go with the row, and leave who uses the keyboard at the top of the page.
      neighbour?.querySelector('button')?.focus();
      // Only the one that is open closes.
      for (const { id } of own) {
        close(id);
      }
    }
  };

  const handleOpenChange = (isOpen: boolean): void => {
    // What a search found stays in sight, and says nothing of how the project is left after it.
    if (!isSearching) {
      fold(project.id, !isOpen);
    }
  };

  return (
    <Collapsible render={<li ref={itemRef} />} open={isShown} onOpenChange={handleOpenChange}>
      <ProjectRow
        project={project}
        threadCount={status === 'ready' ? own.length : null}
        hidden={isShown ? [] : own}
        onCreate={onCreate}
        onDelete={() => void handleDelete()}
      />
      <CollapsibleContent>
        {shown.length === 0 && status === 'ready' ? (
          <p className="py-1 pl-8 text-sm text-muted-foreground">No threads yet</p>
        ) : (
          <SidebarMenu className="gap-0.5 pt-0.5 pl-6">
            {shown.map((thread) => (
              <ThreadListItem key={thread.id} thread={thread} />
            ))}
          </SidebarMenu>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
