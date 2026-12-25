import { ChevronRightIcon, FilesIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileTile } from '~/components/file-tile';
import { Button } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useShownFiles, useShownFilesActions } from '~/state/shown-files/shown-files.context';
import { areShown } from '~/state/shown-files/shown-files.selectors';

/**
 * The files that go with a message of the user's, over what it says, in one line however many there are, so that what was said stays
 * the main thing: a button that says how many and shows them beside the messages. One alone is there by its name, and opens at once.
 */
export function MessageFiles({ files }: { readonly files: readonly ThreadFile[] }) {
  const { threadId } = useOpenThread();
  const shown = useShownFiles();
  const { show, hide } = useShownFilesActions();
  const [first] = files;
  if (threadId === null || first === undefined) {
    return null;
  }
  if (files.length === 1) {
    return (
      <div className="max-w-full self-end">
        <FileTile threadId={threadId} file={first} isSent />
      </div>
    );
  }
  const isShown = areShown(shown, files);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-expanded={isShown}
      onClick={() => {
        if (isShown) {
          hide();
        } else {
          show(files, { areSent: true });
        }
      }}
      className="self-end text-sm font-normal"
    >
      <FilesIcon className="text-muted-foreground" />
      {t('common.files', { count: files.length })}
      <ChevronRightIcon className="text-muted-foreground" />
    </Button>
  );
}
