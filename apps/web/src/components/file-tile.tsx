import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { fileUrl, isPicture } from '~/helpers/thread-file.helper';
import { t } from '~/i18n/i18n';

const TILE_CLASS =
  'block h-14 overflow-hidden rounded-xl border bg-background outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

/** A file the server has: a small picture that opens large, and any other by its name, which downloads it. */
export function FileTile({ threadId, file }: { readonly threadId: string; readonly file: ThreadFile }) {
  const { filename: name, size } = file;
  const url = fileUrl(threadId, file);
  if (!isPicture(file)) {
    return (
      <a href={url} download={name} aria-label={t('files.download', { name })} className={TILE_CLASS}>
        <FileLabel name={name} size={size} />
      </a>
    );
  }
  return (
    <Dialog>
      <DialogTrigger aria-label={t('files.preview', { name })} title={name} className={`${TILE_CLASS} w-14 cursor-zoom-in`}>
        <img src={url} alt="" className="size-full object-cover" />
      </DialogTrigger>
      <DialogContent className="w-fit max-w-[calc(100%-2rem)] sm:max-w-[min(64rem,calc(100%-4rem))]">
        <DialogTitle className="truncate pr-8 leading-normal">{name}</DialogTitle>
        <img src={url} alt={name} className="max-h-[75dvh] min-h-0 max-w-full justify-self-center rounded-lg object-contain" />
      </DialogContent>
    </Dialog>
  );
}
