import { DownloadIcon } from 'lucide-react';
import { useEffect } from 'react';

import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { SidePanel } from '~/components/side-panel';
import { fileUrl, isPicture } from '~/helpers/thread-file.helper';
import { t } from '~/i18n/i18n';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useShownFiles, useShownFilesActions } from '~/state/shown-files/shown-files.context';
import { filesStillThere } from '~/state/shown-files/shown-files.selectors';

/** A file to be downloaded, and under it what is in it, when that is a picture. */
function ShownFile({ threadId, file }: { readonly threadId: string; readonly file: ThreadFile }) {
  const { filename: name, size } = file;
  const url = fileUrl(threadId, file);
  return (
    <li className="shrink-0 overflow-hidden rounded-lg border">
      <a
        href={url}
        download={name}
        aria-label={t('files.download', { name })}
        className="flex h-14 items-center pr-3 outline-none hover:bg-muted focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <FileLabel name={name} size={size} className="w-auto flex-1" />
        <DownloadIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </a>
      {isPicture(file) && (
        <img src={url} alt={name} loading="lazy" className="max-h-[70dvh] min-h-24 w-full border-t bg-muted object-contain" />
      )}
    </li>
  );
}

/** The files of a message, or one of the message box, for as long as they are in the thread. */
export function FilesPanel() {
  const { entries, queuedMessages } = useOpenThread();
  const shown = useShownFiles();
  const { hide } = useShownFilesActions();
  const { threadId } = shown;
  const files = filesStillThere(shown, { entries, queuedMessages });
  const [first] = files;
  const areGone = shown.files.length > 0 && first === undefined;

  useEffect(() => {
    if (areGone) {
      hide();
    }
  }, [areGone, hide]);

  const title = files.length === 1 && first ? first.filename : t('common.files', { count: files.length });
  return (
    <SidePanel title={title} closeLabel={t('files.close')} isShown={threadId !== null && files.length > 0} onClose={hide}>
      {() => (
        <ul aria-label={t('files.all')} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          {threadId !== null && files.map((file) => <ShownFile key={file.id} threadId={threadId} file={file} />)}
        </ul>
      )}
    </SidePanel>
  );
}
