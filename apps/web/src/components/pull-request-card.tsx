import { ChevronRightIcon, ExternalLinkIcon, GitPullRequestIcon } from 'lucide-react';
import { useReducer } from 'react';

import type { PullRequest } from '@cortex/protocol';

import { Markdown } from '~/components/markdown';
import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';

const commits = (count: number): string => `${String(count)} ${count === 1 ? 'commit' : 'commits'}`;

/** Where a pull request goes and what is in it, as it is by now. */
function summaryOf({ githubName, base, opened, unpushedCount }: PullRequest): string {
  if (opened === null) {
    return `${commits(unpushedCount)} into ${base} of ${githubName}. Not on GitHub yet.`;
  }
  return unpushedCount === 0 ? githubName : `${githubName}, ${commits(unpushedCount)} not pushed yet`;
}

/** A pull request of the open thread's: what the agent proposes, which only the user opens, and once it is open the way to it. */
export function PullRequestCard({ pullRequest }: { readonly pullRequest: PullRequest }) {
  const { pushPullRequest, dismissPullRequest } = useThreadChangesActions();
  const [isBusy, setIsBusy] = useReducer((_: boolean, next: boolean) => next, false);
  const { id, title, body, opened, unpushedCount } = pullRequest;

  const run = async (action: () => Promise<unknown>): Promise<void> => {
    setIsBusy(true);
    await action();
    setIsBusy(false);
  };

  return (
    <section aria-label={`Pull request: ${title}`} className="flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <GitPullRequestIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 basis-60">
          <p className="font-medium wrap-anywhere">{title}</p>
          <p className="text-xs wrap-anywhere text-muted-foreground">{summaryOf(pullRequest)}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {opened !== null && (
            <a href={opened.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 underline-offset-4 hover:underline">
              #{opened.number}
              <ExternalLinkIcon aria-label="on GitHub" className="size-3" />
            </a>
          )}
          {opened === null && (
            <Button type="button" variant="ghost" size="sm" disabled={isBusy} onClick={() => void run(() => dismissPullRequest(id))}>
              Dismiss
            </Button>
          )}
          {(opened === null || unpushedCount > 0) && (
            <Button type="button" size="sm" disabled={isBusy} onClick={() => void run(() => pushPullRequest(pullRequest))}>
              {opened === null ? 'Push and open' : `Push ${commits(unpushedCount)}`}
            </Button>
          )}
        </div>
      </div>
      {opened === null && body !== '' && (
        <Collapsible defaultOpen>
          <CollapsibleTrigger className="group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronRightIcon aria-hidden="true" className="size-3 group-data-panel-open:rotate-90" />
            Description
          </CollapsibleTrigger>
          <CollapsibleContent className="max-h-60 overflow-y-auto pt-2">
            <Markdown text={body} />
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  );
}
