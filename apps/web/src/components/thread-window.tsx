import { CircleAlertIcon, MessagesSquareIcon } from 'lucide-react';
import { Link } from 'react-router';

import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { NoticePage } from '~/components/notice';
import { ThreadNotFoundPicture } from '~/components/pictures';
import { QueuedMessages } from '~/components/queued-messages';
import { ThreadHeader } from '~/components/thread-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { buttonVariants } from '~/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { SidebarInset } from '~/components/ui/sidebar';
import { useOpenThread } from '~/contexts/open-thread-context';

function Welcome() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <MessagesSquareIcon />
        </EmptyMedia>
        <EmptyTitle>
          <h1>Welcome to Simple Threads</h1>
        </EmptyTitle>
        <EmptyDescription>Select a thread or create a new one to get started</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function ThreadWindow() {
  const { threadId, status, error } = useOpenThread();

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
    <SidebarInset className="min-w-0">
      <ThreadHeader />
      {threadId === null ? (
        <Welcome />
      ) : (
        <>
          <MessageList />
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-4">
            <QueuedMessages />
            {error !== null && (
              <Alert variant="destructive">
                <CircleAlertIcon />
                <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
              </Alert>
            )}
            {/* Keyed, so a draft does not follow the reader into another thread. */}
            <MessageComposer key={threadId} />
          </div>
        </>
      )}
    </SidebarInset>
  );
}
