import { ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
import { useNavigate } from 'react-router';

import type { Agent } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { Button } from '~/components/ui/button';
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
import { formatRun } from '~/helpers/run.helper';
import { t } from '~/i18n/i18n';
import { AGENTS_PATH } from '~/paths';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isAvailable, runOfAgent, shownAgents, statusOf } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The row that leads to the agents' page, rather than picking one. No agent has it for an id. */
const MANAGE = 'manage';

/** An agent to pick, with what it runs on; or why it cannot be picked, by how the login of its harness stands. */
function AgentItem({ agent }: { readonly agent: Agent }) {
  const { harnesses } = useAgentList();
  const id = useId();
  const isSetUp = isAvailable(agent, harnesses);
  const run = runOfAgent(agent, harnesses);
  return (
    <SelectItem
      value={agent.id}
      disabled={!isSetUp}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-run`}
      className="rounded-lg py-1.5 pr-9 pl-2.5"
    >
      <HarnessIcon harness={agent.harness} className="mt-0.5" />
      {/* Its width is set by hand, as the item does not shrink its text: what is left beside the icon. */}
      <span className="flex max-w-56 flex-col">
        <span id={`${id}-name`} className="truncate font-medium">
          {agent.name}
        </span>
        <span id={`${id}-run`} className="truncate text-xs text-muted-foreground">
          {isSetUp ? run && formatRun(run) : t(`harness.status.${statusOf(agent.harness, harnesses) ?? 'not_set_up'}`)}
        </span>
      </span>
    </SelectItem>
  );
}

/**
 * Which agent the open thread is with. It can be changed until the first message, which takes the choice to the server; from then on
 * it shows the thread's own, disabled. One somebody made for a harness that is not set up shows, and cannot be picked; the
 * built-in one of such a harness does not.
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
  if (hasMessages(openThread)) {
    return (
      // Where the picker had its icon, name and arrow, so that nothing moves as the first message is sent. Only `aria-disabled`, as one
      // that is `disabled` would dim the whole message box.
      <Button
        type="button"
        variant="ghost"
        disabled
        focusableWhenDisabled
        className="-ml-1 max-w-64 min-w-0 rounded-full border-transparent px-2 text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        <span className="sr-only">{t('agents.ofThread')} </span>
        <HarnessIcon harness={thread.agent.harness} />
        <span className="truncate">{thread.agent.name}</span>
        <ChevronDownIcon className="size-4 text-muted-foreground" />
      </Button>
    );
  }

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
        aria-label={t('common.agent')}
        className="-ml-1 max-w-64 min-w-0 rounded-full border-transparent px-2 font-medium text-foreground hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <HarnessIcon harness={chosen.harness} />
          <span className="truncate">{chosen.name}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-80 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">{t('agents.forWholeThread')}</SelectLabel>
          {shownAgents(agents, harnesses).map((agent) => (
            <AgentItem key={agent.id} agent={agent} />
          ))}
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value={MANAGE} className="rounded-lg py-2 pl-2.5">
          {t('agents.manage')}
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
