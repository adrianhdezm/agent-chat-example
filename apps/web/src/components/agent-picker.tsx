import { cn } from 'cn';
import { useNavigate } from 'react-router';

import type { Agent } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { InputGroupText } from '~/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '~/components/ui/select';
import { AGENTS_PATH } from '~/paths';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isAvailable, shownAgents, statusOf } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The row that leads to the agents' page, rather than picking one. No agent has it for an id. */
const MANAGE = 'manage';

/**
 * Which agent the open thread is with. It can be changed until the first message, which takes the choice to the server; from then on a
 * label says the thread's own. One somebody made for a harness that is not set up
 * shows, and cannot be picked; the built-in one of such a harness does not.
 */
export function AgentPicker() {
  const { threads } = useThreadList();
  const { agents, harnesses } = useAgentList();
  const navigate = useNavigate();
  const openThread = useOpenThread();
  const { chooseAgent } = useOpenThreadActions();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (!thread || agents.length === 0) {
    return null;
  }
  // No longer a control: a disabled one would dim the whole message box.
  if (hasMessages(openThread)) {
    return (
      // Where the picker had its icon and name, so that nothing moves as the first message is sent.
      <InputGroupText className="h-8 min-w-0 gap-1.5 pl-[5px] font-medium">
        <HarnessIcon harness={thread.agent.harness} />
        <span className="truncate">
          <span className="sr-only">Agent: </span>
          {thread.agent.name}
        </span>
      </InputGroupText>
    );
  }

  const isBeingChecked = ({ harness }: Pick<Agent, 'harness'>): boolean => statusOf(harness, harnesses) === 'checking';
  const chosen = agents.find(({ id }) => id === openThread.chosenAgentId) ?? thread.agent;
  return (
    <Select
      value={chosen.id}
      onValueChange={(next) => {
        if (next === MANAGE) {
          void navigate(AGENTS_PATH);
        } else if (next !== null) {
          chooseAgent(next);
        }
      }}
    >
      <SelectTrigger
        aria-label="Agent"
        className="-ml-1 max-w-64 min-w-0 rounded-full border-transparent px-2 font-medium hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <HarnessIcon harness={chosen.harness} />
          <span className="truncate">{chosen.name}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-80 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">Agent for this whole thread</SelectLabel>
          {shownAgents(agents, harnesses).map((agent) => (
            <SelectItem key={agent.id} value={agent.id} disabled={!isAvailable(agent, harnesses)} className="rounded-lg py-2 pr-9 pl-2.5">
              <HarnessIcon harness={agent.harness} className="mt-0.5" />
              {/* Set by hand, as the item does not shrink its text: what is left beside the icon, and beside "Not set up". */}
              <span className={cn('truncate font-medium', isAvailable(agent, harnesses) ? 'max-w-56' : 'max-w-36')}>{agent.name}</span>
              {/* The space is for a screen reader, which would run the two together. */}
              {!isAvailable(agent, harnesses) && (
                <span className="text-muted-foreground"> {isBeingChecked(agent) ? 'Checking…' : 'Not set up'}</span>
              )}
            </SelectItem>
          ))}
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value={MANAGE} className="rounded-lg py-2 pl-2.5">
          Manage agents…
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
