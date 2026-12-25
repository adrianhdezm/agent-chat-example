import { ChevronDownIcon } from 'lucide-react';

import { Hint } from '~/components/hint';
import { Button, buttonVariants } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '~/components/ui/dropdown-menu';
import { TooltipTrigger } from '~/components/ui/tooltip';
import { VsCodeIcon } from '~/components/vs-code-icon';
import { vsCodeUrlOf } from '~/helpers/repository.helper';
import { cn } from '~/lib/utils';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useProjectList } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

const NAME = 'Open in VS Code';

/** Not where touch is all there is: VS Code does not run there. */
const LOOK = 'pointer-coarse:hidden';

/**
 * Opens the folder of a repository that the open thread's project is connected to: the user's own, not the thread's worktree. With
 * several, a menu asks which. It is there once there is one.
 */
export function OpenInVsCodeButton() {
  const { threadId } = useOpenThreadSummary();
  const { threads } = useThreadList();
  const { projects } = useProjectList();
  const projectId = threads.find(({ id }) => id === threadId)?.projectId;
  const connected = projects.find(({ id }) => id === projectId)?.repositories ?? [];
  // The folder of one that is not cloned may not be there.
  const repositories = connected.filter(({ status }) => status === 'ready');
  const [first] = repositories;

  if (!first) {
    return null;
  }
  if (repositories.length === 1) {
    return (
      <Hint title={NAME} description={first.folder}>
        <TooltipTrigger
          render={
            <a
              href={vsCodeUrlOf(first.folder)}
              aria-label={NAME}
              className={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }), LOOK)}
            >
              <VsCodeIcon />
            </a>
          }
        />
      </Hint>
    );
  }
  return (
    <DropdownMenu>
      <Hint title={NAME}>
        <DropdownMenuTrigger
          render={<TooltipTrigger render={<Button type="button" variant="outline" size="sm" aria-label={NAME} className={LOOK} />} />}
        >
          <VsCodeIcon />
          <ChevronDownIcon className="text-muted-foreground" />
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-1rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{NAME}</DropdownMenuLabel>
          {repositories.map(({ id, name, folder }) => (
            <DropdownMenuItem
              key={id}
              render={
                <a href={vsCodeUrlOf(folder)}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{folder}</span>
                  </span>
                </a>
              }
            />
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
