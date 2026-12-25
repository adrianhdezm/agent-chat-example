import { CircleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import { ChangesPanel } from '~/components/changes-panel';
import { FilesPanel } from '~/components/files-panel';
import { FirstSetup } from '~/components/first-setup';
import { MessageComposer } from '~/components/message-composer';
import { MessageList } from '~/components/message-list';
import { Notice, NoticePage } from '~/components/notice';
import { ThreadNotFoundPicture, WelcomePicture } from '~/components/pictures';
import { ThreadHeader } from '~/components/thread-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { buttonVariants } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isNothingSetUp } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useShownFiles } from '~/state/shown-files/shown-files.context';

function Welcome() {
  const { harnesses } = useAgentList();
  if (harnesses !== null && isNothingSetUp(harnesses)) {
    return <FirstSetup harnesses={harnesses} />;
  }
  return <Notice picture={<WelcomePicture />} title={t('common.welcome')} description={t('threads.welcomeHint')} />;
}

export function ThreadPage() {
  const { threadId, status, error } = useOpenThread();
  const { files } = useShownFiles();

  if (status === 'not_found') {
    return (
      <NoticePage picture={<ThreadNotFoundPicture />} title={t('threads.notFound')} description={t('threads.notFoundHint')}>
        <Link to="/" className={buttonVariants()}>
          {t('common.goToStart')}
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
      {files.length > 0 ? <FilesPanel /> : <ChangesPanel />}
    </div>
  );
}
