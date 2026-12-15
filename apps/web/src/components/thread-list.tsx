import { MessagesSquareIcon, SquarePenIcon, Trash2Icon } from 'lucide-react';

import type { Thread } from '@agent-chat/shared';

import { Alert, AlertDescription } from '~/components/ui/alert';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar
} from '~/components/ui/sidebar';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';

function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { remove } = useThreadList();
  const { conversation, open } = useOpenThread();
  const { setOpenMobile } = useSidebar();
  const isOpen = thread.id === conversation.threadId;

  const handleDelete = async (): Promise<void> => {
    const isDeleted = await remove(thread.id);
    if (isDeleted && isOpen) {
      open(null);
    }
  };

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        isActive={isOpen}
        aria-current={isOpen ? 'true' : undefined}
        onClick={() => {
          open(thread.id);
          setOpenMobile(false);
        }}
      >
        <span>{thread.title}</span>
      </SidebarMenuButton>
      <SidebarMenuAction type="button" showOnHover aria-label={`Delete ${thread.title}`} onClick={() => void handleDelete()}>
        <Trash2Icon />
      </SidebarMenuAction>
    </SidebarMenuItem>
  );
}

/** The sidebar: every thread, and the button that starts one. On a phone it lies over the conversation until one is opened. */
export function ThreadList() {
  const { threads, error, create } = useThreadList();
  const { open } = useOpenThread();
  const { setOpenMobile } = useSidebar();

  const handleCreate = async (): Promise<void> => {
    const thread = await create();
    if (thread) {
      open(thread.id);
      setOpenMobile(false);
    }
  };

  return (
    <Sidebar>
      <SidebarHeader>
        <p className="flex h-8 items-center gap-2 px-2 text-sm font-semibold">
          <MessagesSquareIcon aria-hidden="true" className="size-4" />
          Simple Threads
        </p>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton type="button" variant="outline" onClick={() => void handleCreate()}>
              <SquarePenIcon />
              <span>New Thread</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {error !== null && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Threads">
          <SidebarGroup>
            <SidebarGroupLabel>Threads</SidebarGroupLabel>
            {threads.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted-foreground">No threads yet</p>
            ) : (
              <SidebarMenu className="gap-0.5">
                {threads.map((thread) => (
                  <ThreadListItem key={thread.id} thread={thread} />
                ))}
              </SidebarMenu>
            )}
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
