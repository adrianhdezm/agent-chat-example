import { CircleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import { ChangesPanel } from '~/components/changes-panel';
import { FirstSetup } from '~/components/first-setup';
import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { Notice, NoticePage } from '~/components/notice';
import { ThreadNotFoundPicture, WelcomePicture } from '~/components/pictures';
import { ThreadHeader } from '~/components/thread-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { buttonVariants } from '~/components/ui/button';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isNothingSetUp } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

function Welcome() {
  const { harnesses } = useAgentList();
  if (harnesses !== null && isNothingSetUp(harnesses)) {
    return <FirstSetup harnesses={harnesses} />;
  }
  return <Notice picture={<WelcomePicture />} title="Welcome to Cortex" description="Select a thread or create a new one to get started" />;
}

export function ThreadPage() {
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
    <div className="flex min-h-0 flex-1">
      {/* `relative` for what the message box puts over all of it while files are dragged in. */}
      <div className="relative flex min-w-0 flex-1 flex-col">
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
              {/* Keyed, so that each thread has a draft of its own. */}
              <MessageComposer key={threadId} threadId={threadId} />
            </div>
          </>
        )}
      </div>
      <ChangesPanel />
    </div>
  );
}
