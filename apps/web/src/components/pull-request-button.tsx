import { ExternalLinkIcon, GitPullRequestIcon } from 'lucide-react';
import { useReducer } from 'react';

import { Hint } from '~/components/hint';
import { Button, buttonVariants } from '~/components/ui/button';
import { TooltipTrigger } from '~/components/ui/tooltip';
import type { RepositoryPullRequest } from '~/helpers/diff.helper';
import { useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';

interface PullRequestButtonProps {
  readonly pullRequest: RepositoryPullRequest;
  /** Whether it says of which repository it is, as when there are several. */
  readonly isNamed: boolean;
}

/** Opens a pull request of what the open thread committed in a repository. Then it leads there, and pushes what is committed since. */
export function PullRequestButton({ pullRequest, isNamed }: PullRequestButtonProps) {
  const { pushPullRequest } = useThreadChangesActions();
  const [isBusy, setIsBusy] = useReducer((_: boolean, next: boolean) => next, false);
  const { repository, title, githubName, opened, unpushedCount } = pullRequest;
  const commits = `${String(unpushedCount)} ${unpushedCount === 1 ? 'commit' : 'commits'}`;
  const name = isNamed ? ` ${repository}` : '';

  const push = async (): Promise<void> => {
    setIsBusy(true);
    await pushPullRequest(pullRequest);
    setIsBusy(false);
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      {opened !== null && (
        <a href={opened.url} target="_blank" rel="noreferrer" title={title} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <GitPullRequestIcon />
          <span>
            #{opened.number}
            {name}
          </span>
          <ExternalLinkIcon aria-label="on GitHub" className="size-3 max-sm:hidden" />
        </a>
      )}
      {(opened === null || unpushedCount > 0) && (
        <Hint title={title} description={`Pushes ${commits} to ${githubName}`}>
          <TooltipTrigger
            render={<Button type="button" variant="outline" size="sm" disabled={isBusy} />}
            onClick={() => {
              void push();
            }}
          >
            {opened === null && <GitPullRequestIcon />}
            {opened === null ? `Create PR${name}` : `Push ${commits}`}
          </TooltipTrigger>
        </Hint>
      )}
    </div>
  );
}
