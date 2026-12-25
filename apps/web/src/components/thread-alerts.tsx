import { useEffect, useEffectEvent, useRef } from 'react';

import type { Thread } from '@cortex/protocol';

import { notify } from '~/helpers/notification.helper';
import { titleOf } from '~/helpers/thread-title.helper';
import { usePageInSight } from '~/hooks/use-page-in-sight';
import { t } from '~/i18n/i18n';
import { useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { newlyFinished, unseenCount } from '~/state/thread-list/thread-list.selectors';

const TITLE = 'Cortex';

/**
 * Tells of agents that finished while nobody looked, where it shows without the page: how many there are, in the title of the tab, and
 * each as it finishes, with a notification, while the page is out of sight and the user wants them. Draws nothing.
 */
export function ThreadAlerts() {
  const { threads } = useThreadList();
  const { isConnected } = useOpenThreadSummary();
  const { open } = useOpenThreadActions();
  const isInSight = usePageInSight();
  // Out of touch with the server, the page cannot know.
  const count = isConnected ? unseenCount(threads) : 0;
  const beforeRef = useRef<readonly Thread[]>([]);

  useEffect(() => {
    document.title = count === 0 ? TITLE : `(${String(count)}) ${TITLE}`;
    return () => {
      document.title = TITLE;
    };
  }, [count]);

  // A notification can be clicked much later, with another thread open by then.
  const openNow = useEffectEvent(open);

  useEffect(() => {
    const finished = newlyFinished(beforeRef.current, threads);
    beforeRef.current = threads;
    if (isInSight) {
      return;
    }
    for (const thread of finished) {
      notify({
        title: titleOf(thread),
        body: t('notifications.finished'),
        tag: thread.id,
        onClick: () => {
          openNow(thread.id);
        }
      });
    }
  }, [threads, isInSight]);

  return null;
}
