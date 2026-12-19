import { BoxIcon } from 'lucide-react';
import { useNavigate } from 'react-router';

import type { Environment } from '@cortex/protocol';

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
import { ENVIRONMENTS_PATH } from '~/router/paths';
import { useEnvironmentList } from '~/state/environment-list/environment-list.context';
import { openEnvironments } from '~/state/environment-list/environment-list.selectors';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The row that leads to the environments' page, rather than picking one. No environment has it for an id. */
const MANAGE = 'manage';

/** An environment to pick, or why it cannot be yet. */
function EnvironmentItem({ environment }: { readonly environment: Environment }) {
  return (
    <SelectItem value={environment.id} disabled={environment.setupStatus !== 'ready'} className="rounded-lg py-2 pr-9 pl-2.5">
      <BoxIcon className="mt-0.5" />
      <span className="max-w-40 truncate font-medium">{environment.name}</span>
      {/* The space is for a screen reader, which would run the two together. */}
      {environment.setupStatus !== 'ready' && (
        <span className="text-muted-foreground"> {environment.setupStatus === 'failed' ? 'Setup failed' : 'Setting up'}</span>
      )}
    </SelectItem>
  );
}

/**
 * Which environment the open thread is in, changed until the first message as the agent is. Nothing while there is only the default
 * one, nor for a thread from before there were any.
 */
export function EnvironmentPicker() {
  const { threads } = useThreadList();
  const { environments } = useEnvironmentList();
  const open = openEnvironments(environments);
  const navigate = useNavigate();
  const openThread = useOpenThread();
  const { chooseEnvironment } = useOpenThreadActions();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (!thread?.environment) {
    return null;
  }
  if (hasMessages(openThread)) {
    if (environments.length < 2) {
      return null;
    }
    return (
      <InputGroupText className="h-8 min-w-0 gap-1.5 pl-[5px] font-medium">
        <BoxIcon aria-hidden="true" />
        <span className="truncate">
          <span className="sr-only">Environment: </span>
          {thread.environment.name}
        </span>
      </InputGroupText>
    );
  }

  if (open.length < 2) {
    return null;
  }
  const chosen = open.find(({ id }) => id === openThread.chosenEnvironmentId) ?? thread.environment;
  return (
    <Select
      value={chosen.id}
      onValueChange={(next) => {
        if (next === MANAGE) {
          void navigate(ENVIRONMENTS_PATH);
        } else if (next !== null) {
          chooseEnvironment(next);
        }
      }}
    >
      <SelectTrigger
        aria-label="Environment"
        className="-ml-1 max-w-64 min-w-0 rounded-full border-transparent px-2 font-medium hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <BoxIcon />
          <span className="truncate">{chosen.name}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-72 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">Environment for this whole thread</SelectLabel>
          {open.map((environment) => (
            <EnvironmentItem key={environment.id} environment={environment} />
          ))}
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value={MANAGE} className="rounded-lg py-2 pl-2.5">
          Manage environments…
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
