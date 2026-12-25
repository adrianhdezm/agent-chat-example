import { ArrowUpIcon, GitPullRequestIcon } from 'lucide-react';

import type { PullRequestPush } from '@cortex/protocol';

import { PullRequestState } from '~/components/pull-request-state';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '~/components/ui/dropdown-menu';
import { t } from '~/i18n/i18n';
import { useThreadPullRequests } from '~/state/thread-pull-requests/thread-pull-requests.context';

interface PullRequestsMenuProps {
  readonly onPush: (push: PullRequestPush) => void;
}

/** The list of the open thread's pull requests, which leads to each on GitHub, and under it what can be pushed. */
export function PullRequestsMenu({ onPush }: PullRequestsMenuProps) {
  const { opened, pushes, error } = useThreadPullRequests();
  return (
    <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-1rem)]">
      {opened.map(({ githubName, number, title, url, state }) => (
        <DropdownMenuItem
          key={url}
          className="gap-3"
          render={
            <a href={url} target="_blank" rel="noreferrer">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {githubName} #{number}
                </span>
              </span>
              <PullRequestState state={state} />
            </a>
          }
        />
      ))}
      {error !== null && opened.length > 0 && (
        <p className="px-1.5 py-1 text-xs text-muted-foreground">{t('pullRequests.outdated', { error })}</p>
      )}
      {opened.length > 0 && pushes.length > 0 && <DropdownMenuSeparator />}
      {pushes.map((wanted) => (
        <DropdownMenuItem
          key={wanted.repository}
          className="gap-3"
          onClick={() => {
            onPush(wanted);
          }}
        >
          {wanted.number === null ? <GitPullRequestIcon /> : <ArrowUpIcon />}
          <span className="min-w-0 flex-1">
            <span className="block truncate">
              {wanted.number === null
                ? t('pullRequests.createOf', { title: wanted.title })
                : t('pullRequests.pushTo', { count: wanted.commitCount, number: wanted.number })}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {wanted.number === null
                ? t('pullRequests.pushes', { count: wanted.commitCount, name: wanted.githubName })
                : wanted.githubName}
            </span>
          </span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  );
}
