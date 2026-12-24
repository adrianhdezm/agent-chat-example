import { CircleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import { ChangesPanel } from '~/components/changes-panel';
import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { Notice, NoticePage } from '~/components/notice';
import { ThreadNotFoundPicture, WelcomePicture } from '~/components/pictures';
import { PullRequestCard } from '~/components/pull-request-card';
import { ThreadHeader } from '~/components/thread-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { buttonVariants } from '~/components/ui/button';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useThreadChanges } from '~/state/thread-changes/thread-changes.context';

function Welcome() {
  return <Notice picture={<WelcomePicture />} title="Welcome to Cortex" description="Select a thread or create a new one to get started" />;
}

export function ThreadPage() {
  const { threadId, status, error } = useOpenThread();
  const { diffs } = useThreadChanges();
  const pullRequests = diffs.flatMap(({ pullRequest }) => pullRequest ?? []);

  if (status === 'not_found') {
    return (
      <NoticePage
        picture={<ThreadNotFoundPicture />}
        title="Thread not found"
        description="It may have been deleted, or the link is wrong. Your other threads are in the sidebar."
      >
        <Link to="/" className={buttonVariants()}>
          Go to the start
        </Link>
      </NoticePage>
    );
  }
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <ThreadHeader />
        {threadId === null ? (
          <Welcome />
        ) : (
          <>
            <MessageList />
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-4">
              {error !== null && (
                <Alert variant="destructive">
                  <CircleAlertIcon />
                  <AlertDescription className="max-h-48 overflow-y-auto wrap-anywhere whitespace-pre-wrap">{error}</AlertDescription>
                </Alert>
              )}
              {pullRequests.map((pullRequest) => (
                <PullRequestCard key={pullRequest.id} pullRequest={pullRequest} />
              ))}
              {/* Keyed, so a draft does not follow the reader into another thread. */}
              <MessageComposer key={threadId} />
            </div>
          </>
        )}
      </div>
      <ChangesPanel />
    </div>
  );
}
