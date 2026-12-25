import { RotateCwIcon } from 'lucide-react';

import { Button } from '~/components/ui/button';
import { useMissingHarness } from '~/hooks/use-missing-harness';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { retryOf } from '~/state/open-thread/open-thread.selectors';

/** At the end of a thread whose last turn did not get done: a button that asks the agent the same again, in place of that turn. */
export function RetryTurn() {
  const openThread = useOpenThread();
  const { send } = useOpenThreadActions();
  const missing = useMissingHarness();
  const retry = retryOf(openThread);
  if (retry === null || !openThread.isConnected || missing !== null) {
    return null;
  }
  return (
    <div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
      <RotateCwIcon aria-hidden="true" className="size-4 shrink-0" />
      <p className="min-w-0">Sends your message again, in place of this turn. Files that changed stay as they are.</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ml-auto"
        onClick={() => {
          send(retry.content, { files: retry.files, rewindTo: retry.messageId });
        }}
      >
        Retry
      </Button>
    </div>
  );
}
