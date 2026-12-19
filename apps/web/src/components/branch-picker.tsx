import { GitBranchIcon } from 'lucide-react';
import { useReducer } from 'react';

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
import { branchListReducer, emptyBranchList } from '~/lib/branch-list';
import { fetchBranches } from '~/services/environment.service';
import { useEnvironmentList } from '~/state/environment-list/environment-list.context';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The row for a new branch. No branch has it for a name: git allows no space in one. */
const NEW = 'new branch';

/** The branches of one environment. Keyed by it, so that those of another are never shown. */
function BranchSelect({ environmentId }: { readonly environmentId: string }) {
  const { chosenBranch } = useOpenThread();
  const { chooseBranch } = useOpenThreadActions();
  const [{ status, branches }, dispatch] = useReducer(branchListReducer, emptyBranchList);

  const load = async (): Promise<void> => {
    dispatch({ type: 'asked' });
    try {
      const loaded = await fetchBranches(environmentId);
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
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">
            {status === 'loading' && 'Loading branches…'}
            {status === 'failed' && 'The branches could not be loaded'}
            {status === 'ready' && (branches.length === 0 ? 'There are no other branches' : 'Or go on with one')}
          </SelectLabel>
          {branches.map((branch) => (
            <SelectItem key={branch} value={branch} className="rounded-lg py-2 pr-9 pl-2.5">
              <span className="max-w-60 truncate font-medium">{branch}</span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** Which branch the open thread starts on, in an environment with repositories. After its first message, the one its agent is on. */
export function BranchPicker() {
  const { threads } = useThreadList();
  const { environments } = useEnvironmentList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (hasMessages(openThread)) {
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
  return environment && environment.repositories.length > 0 ? <BranchSelect key={environment.id} environmentId={environment.id} /> : null;
}
