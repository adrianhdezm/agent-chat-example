import { ChangesButton } from '~/components/changes-button';
import { OpenInVsCodeButton } from '~/components/open-in-vs-code-button';
import { PageHeader } from '~/components/page-header';
import { PullRequestsButton } from '~/components/pull-requests-button';
import { titleOf } from '~/helpers/thread-title.helper';
import { formatTokens } from '~/helpers/turn.helper';
import { t } from '~/i18n/i18n';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The bar over the messages: the sidebar's toggle and, with a thread open, its title, its tokens, what it changed, its pull requests and VS Code. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { threadId } = useOpenThreadSummary();
  const thread = threads.find(({ id }) => id === threadId);
  const tokens = thread && formatTokens(thread.usage);

  return (
    <PageHeader>
      {threadId !== null && (
        <>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-medium">{thread ? titleOf(thread) : t('threads.one')}</h1>
            {tokens != null && <p className="truncate text-xs text-muted-foreground tabular-nums">{t('usage.total', { tokens })}</p>}
          </div>
          <ChangesButton />
          <PullRequestsButton />
          <OpenInVsCodeButton />
        </>
      )}
    </PageHeader>
  );
}
