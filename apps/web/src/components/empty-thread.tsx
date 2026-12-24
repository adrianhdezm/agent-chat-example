import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import { listNames } from '~/helpers/repository.helper';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useProjectList } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** What a thread shows before its first message, and the repositories it will have when its project is connected to any. */
export function EmptyThread() {
  const { threadId } = useOpenThread();
  const { threads } = useThreadList();
  const { projects } = useProjectList();
  const projectId = threads.find(({ id }) => id === threadId)?.projectId;
  const repositories = projects.find(({ id }) => id === projectId)?.repositories ?? [];

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Ask the Agent a question...</EmptyTitle>
        <EmptyDescription>Or give it a task to do in the workspace</EmptyDescription>
        {repositories.length > 0 && (
          <EmptyDescription>It gets a fresh worktree of {listNames(repositories)} with your first message</EmptyDescription>
        )}
      </EmptyHeader>
    </Empty>
  );
}
