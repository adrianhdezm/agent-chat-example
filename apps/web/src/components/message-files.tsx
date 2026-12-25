import { ChevronRightIcon, FilesIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileTile } from '~/components/file-tile';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { t } from '~/i18n/i18n';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

/**
 * The files that go with a message of the user's, over what it says, in one line however many there are, so that what was said stays
 * the main thing: a button that says how many and opens the list of them. One alone is there by its name, and opens at once.
 */
export function MessageFiles({ files }: { readonly files: readonly ThreadFile[] }) {
  const { threadId } = useOpenThread();
  const [first] = files;
  if (threadId === null || first === undefined) {
    return null;
  }
  if (files.length === 1) {
    return (
      <div className="max-w-full self-end">
        <FileTile threadId={threadId} file={first} look="chip" />
      </div>
    );
  }
  const count = t('common.files', { count: files.length });
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" className="self-end text-sm font-normal" />}>
        <FilesIcon className="text-muted-foreground" />
        {count}
        <ChevronRightIcon className="text-muted-foreground" />
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="leading-normal">{count}</DialogTitle>
        <ul aria-label={t('files.all')} className="-m-1 flex max-h-[60dvh] scrollbar-thin flex-col gap-2 overflow-y-auto p-1">
          {files.map((file) => (
            <li key={file.id}>
              <FileTile threadId={threadId} file={file} look="row" />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
