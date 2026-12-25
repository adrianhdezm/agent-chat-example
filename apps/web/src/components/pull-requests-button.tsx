import { GitPullRequestIcon } from 'lucide-react';
import { useReducer } from 'react';

import type { PullRequestPush } from '@cortex/protocol';

import { Hint } from '~/components/hint';
import { PullRequestState } from '~/components/pull-request-state';
import { PullRequestsMenu } from '~/components/pull-requests-menu';
import { Button } from '~/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { TooltipTrigger } from '~/components/ui/tooltip';
import { t } from '~/i18n/i18n';
import { useThreadPullRequests, useThreadPullRequestsActions } from '~/state/thread-pull-requests/thread-pull-requests.context';

/**
 * The pull requests of the open thread. Without any it opens the first, of what is committed. Then it says how far they are, and has a
 * list that leads to each and pushes what is committed since. A dot says that there is something to push.
 */
export function PullRequestsButton() {
  const { opened, pushes } = useThreadPullRequests();
  const { refresh, push } = useThreadPullRequestsActions();
  const [isBusy, setIsBusy] = useReducer((_: boolean, next: boolean) => next, false);
  const [latest] = opened;
  const [first] = pushes;

  const start = async (wanted: PullRequestPush): Promise<void> => {
    setIsBusy(true);
    await push(wanted);
    setIsBusy(false);
  };

  if (!latest && !first) {
    return null;
  }
  if (!latest && first && pushes.length === 1) {
    return (
      <Hint title={first.title} description={t('pullRequests.pushes', { count: first.commitCount, name: first.githubName })}>
        <TooltipTrigger
          render={<Button type="button" variant="outline" size="sm" disabled={isBusy} />}
          onClick={() => {
            void start(first);
          }}
        >
          <GitPullRequestIcon />
          {t('pullRequests.create')}
        </TooltipTrigger>
      </Hint>
    );
  }

  return (
    <DropdownMenu
      onOpenChange={(isOpen) => {
        if (isOpen) {
          void refresh();
        }
      }}
    >
      <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" disabled={isBusy} className="relative" />}>
        {latest && opened.length === 1 ? (
          <>
            #{latest.number} <PullRequestState state={latest.state} className="max-sm:sr-only" />
          </>
        ) : (
          <>
            <GitPullRequestIcon />
            {latest ? t('pullRequests.several', { count: opened.length }) : t('pullRequests.create')}
          </>
        )}
        {latest && first && (
          <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-background bg-signal">
            <span className="sr-only">{t('pullRequests.toPush')}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <PullRequestsMenu
        onPush={(wanted) => {
          void start(wanted);
        }}
      />
    </DropdownMenu>
  );
}
