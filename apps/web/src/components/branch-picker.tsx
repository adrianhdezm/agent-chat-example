import { GitBranchIcon } from 'lucide-react';
import { useReducer } from 'react';

import type { Environment, Thread } from '@cortex/protocol';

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
import { useEnvironmentList } from '~/contexts/environment-list-context';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import * as api from '~/lib/api';
import { branchListReducer, emptyBranchList } from '~/lib/branch-list';
import { hasMessages } from '~/lib/open-thread';
import { agentNamesOf, openBranchesOf } from '~/lib/shared-files';
import { cn } from '~/lib/utils';

/** The row for a new branch. No branch has it for a name: git allows no space in one. */
const NEW = 'new branch';

interface BranchGroupProps {
  readonly label: string;
  readonly branches: readonly { readonly name: string; readonly threads?: readonly Thread[] }[];
}

function BranchGroup({ label, branches }: BranchGroupProps) {
  return (
    <SelectGroup className="p-0">
      <SelectLabel className="px-2.5 pt-1.5 pb-2">{label}</SelectLabel>
      {branches.map(({ name, threads = [] }) => (
        <SelectItem key={name} value={name} className="rounded-lg py-2 pr-9 pl-2.5">
          <span className={cn('truncate font-medium', threads.length > 0 ? 'max-w-40' : 'max-w-60')}>{name}</span>
          {threads.length > 0 && <span className="max-w-24 truncate text-muted-foreground"> {agentNamesOf(threads)}</span>}
        </SelectItem>
      ))}
    </SelectGroup>
  );
}

const ON_GITHUB = {
  loading: 'Loading branches…',
  failed: 'The branches could not be loaded',
  ready: 'On GitHub'
} as const;

/** The branches of one environment: those other threads are on, which then share their files, and the others. Keyed by the environment. */
function BranchSelect({ environment }: { readonly environment: Environment }) {
  const { chosenBranch, chooseBranch } = useOpenThread();
  const { threads } = useThreadList();
  const open = openBranchesOf(environment, threads);
  const [{ status, branches }, dispatch] = useReducer(branchListReducer, emptyBranchList);

  const others = branches.filter((branch) => !open.some(({ name }) => name === branch)).map((name) => ({ name }));

  const load = async (): Promise<void> => {
    dispatch({ type: 'asked' });
    try {
      const loaded = await api.fetchBranches(environment.id);
      dispatch({ type: 'loaded', branches: loaded });
    } catch (err) {
      console.error('Could not load the branches', err);
      dispatch({ type: 'failed' });
    }
  };

  return (
    <Select
      value={chosenBranch ?? NEW}
      onOpenChange={(isOpen) => {
        if (isOpen) {
          void load();
        }
      }}
      onValueChange={(next) => {
        chooseBranch(next === NEW ? null : next);
      }}
    >
      <SelectTrigger
        aria-label="Branch"
        className="-ml-1 max-w-64 min-w-0 rounded-full border-transparent px-2 font-medium hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <GitBranchIcon />
          <span className="truncate">{chosenBranch ?? 'New branch'}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-80 rounded-xl p-1.5">
        <SelectItem value={NEW} className="rounded-lg py-2 pr-9 pl-2.5">
          <span className="font-medium">New branch</span>
          <span className="text-muted-foreground"> The agent names it</span>
        </SelectItem>
        <SelectSeparator />
        {open.length > 0 && <BranchGroup label="In the same files as another agent" branches={open} />}
        <BranchGroup
          label={status === 'ready' && others.length === 0 ? 'There are no other branches' : ON_GITHUB[status]}
          branches={others}
        />
      </SelectContent>
    </Select>
  );
}

/**
 * Which branch the open thread starts on, in an environment with repositories. After its first message, or beside
 * another thread, the one its agent is on.
 */
export function BranchPicker() {
  const { threads } = useThreadList();
  const { environments } = useEnvironmentList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (hasMessages(openThread) || thread?.workingCopyId != null) {
    return thread?.branch == null ? null : (
      <InputGroupText className="h-8 min-w-0 gap-1.5 pl-[5px] font-medium">
        <GitBranchIcon aria-hidden="true" />
        <span className="truncate">
          <span className="sr-only">Branch: </span>
          {thread.branch}
        </span>
      </InputGroupText>
    );
  }
  const environmentId = openThread.chosenEnvironmentId ?? thread?.environment?.id;
  const environment = environments.find(({ id }) => id === environmentId);
  return environment && environment.repositories.length > 0 ? <BranchSelect key={environment.id} environment={environment} /> : null;
}
