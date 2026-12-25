import { ChevronRightIcon, FilesIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileTile } from '~/components/file-tile';
import { FileViewer } from '~/components/file-viewer';
import { Button } from '~/components/ui/button';
import { Dialog, DialogTrigger } from '~/components/ui/dialog';
import { t } from '~/i18n/i18n';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

/**
 * The files that go with a message of the user's, over what it says, in one line however many there are, so that what was said stays
 * the main thing: a button that says how many and opens them all in a dialog. One alone is there by its name, and opens at once.
 */
export function MessageFiles({ files }: { readonly files: readonly ThreadFile[] }) {
  const { threadId } = useOpenThread();
  const [first, ...more] = files;
  if (threadId === null || first === undefined) {
    return null;
  }
  if (more.length === 0) {
    return (
      <div className="max-w-full self-end">
        <FileTile threadId={threadId} file={first} isSent />
      </div>
    );
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" className="self-end text-sm font-normal" />}>
        <FilesIcon className="text-muted-foreground" />
        {t('common.files', { count: files.length })}
        <ChevronRightIcon className="text-muted-foreground" />
      </DialogTrigger>
      <FileViewer threadId={threadId} files={[first, ...more]} />
    </Dialog>
  );
}
