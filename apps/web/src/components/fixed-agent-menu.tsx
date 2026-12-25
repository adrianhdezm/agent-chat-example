import type { Agent, Thread } from '@cortex/protocol';

import { ComposerMenuTrigger } from '~/components/composer-menu-trigger';
import { HarnessIcon } from '~/components/harness-icon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '~/components/ui/dropdown-menu';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isAvailable } from '~/state/agent-list/agent-list.selectors';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { useProjectListActions } from '~/state/project-list/project-list.context';
import { useThreadListActions } from '~/state/thread-list/thread-list.context';

/** The agent of a thread in which something has been said: why it cannot change by then, and a new thread, in the same project, with another. */
export function FixedAgentMenu({ thread: { agent, projectId } }: { readonly thread: Thread }) {
  const { agents, harnesses } = useAgentList();
  const { create } = useThreadListActions();
  const { fold } = useProjectListActions();
  const { open } = useOpenThreadActions();
  const others = agents.filter(({ id }) => id !== agent.id);

  const startWith = async (other: Agent): Promise<void> => {
    const result = await create(projectId ?? undefined);
    if (result.ok) {
      if (projectId !== null) {
        fold(projectId, false);
      }
      open(result.value.id, other.id);
    }
  };

  return (
    <DropdownMenu>
      {/* Where the picker had its icon and name, so that nothing moves as the first message is sent. */}
      <ComposerMenuTrigger label="Agent" className="-ml-1 max-w-64">
        <HarnessIcon harness={agent.harness} />
        <span className="truncate">{agent.name}</span>
      </ComposerMenuTrigger>
      <DropdownMenuContent side="top" sideOffset={8} className="w-80 max-w-(--available-width) rounded-xl p-1.5">
        <div className="flex flex-col gap-0.5 px-2.5 py-1.5">
          <p className="text-sm font-medium wrap-anywhere">This thread stays with {agent.name}</p>
          <p className="text-xs text-muted-foreground">What was said belongs to one agent. You can still change its model and effort.</p>
        </div>
        {others.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2.5 pt-1.5 pb-2 font-normal">Start a new thread with</DropdownMenuLabel>
              {others.map((other) => (
                <DropdownMenuItem
                  key={other.id}
                  disabled={!isAvailable(other, harnesses)}
                  onClick={() => {
                    void startWith(other);
                  }}
                  className="gap-2 rounded-lg px-2.5 py-1.5 font-medium pointer-coarse:min-h-11"
                >
                  <HarnessIcon harness={other.harness} />
                  <span className="truncate">{other.name}</span>
                  {!isAvailable(other, harnesses) && <span className="ml-auto shrink-0 font-normal text-muted-foreground">Not set up</span>}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
