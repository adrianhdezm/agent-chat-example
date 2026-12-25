import { FileIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { fileUrl, isPicture } from '~/helpers/thread-file.helper';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

/** How much room a file has: a tile among others, where a picture is all picture, a row of a list, or a small button of one line. */
type FileLook = 'tile' | 'row' | 'chip';

const BASE_CLASS =
  'block overflow-hidden border bg-background text-left outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const LOOK_CLASS: Record<FileLook, string> = {
  tile: 'h-14 rounded-xl',
  row: 'h-14 w-full rounded-xl',
  chip: 'flex h-7 max-w-60 items-center gap-1.5 rounded-lg px-2 text-sm [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground'
};

interface FileTileProps {
  readonly threadId: string;
  readonly file: ThreadFile;
  readonly look?: FileLook;
}

/** What a file is shown as, in the button or link that opens it. */
function FileFace({ threadId, file, look }: Required<FileTileProps>) {
  const { filename: name, size } = file;
  const url = isPicture(file) ? fileUrl(threadId, file) : null;
  if (look === 'chip') {
    return (
      <>
        {url === null ? <FileIcon /> : <img src={url} alt="" className="size-4.5 shrink-0 rounded-sm object-cover" />}
        <span className="truncate">{name}</span>
      </>
    );
  }
  if (url === null) {
    return <FileLabel name={name} size={size} className={look === 'row' ? 'w-full' : undefined} />;
  }
  return look === 'tile' ? (
    <img src={url} alt="" className="size-full object-cover" />
  ) : (
    <FileLabel
      name={name}
      size={size}
      className="w-full pl-2"
      icon={<img src={url} alt="" className="size-10 rounded-lg object-cover" />}
    />
  );
}

/** A file the server has: a picture opens large, and any other is downloaded. */
export function FileTile({ threadId, file, look = 'tile' }: FileTileProps) {
  const { filename: name } = file;
  const url = fileUrl(threadId, file);
  const className = cn(BASE_CLASS, LOOK_CLASS[look]);
  if (!isPicture(file)) {
    return (
      <a href={url} download={name} title={name} aria-label={t('files.download', { name })} className={className}>
        <FileFace threadId={threadId} file={file} look={look} />
      </a>
    );
  }
  return (
    <Dialog>
      <DialogTrigger
        aria-label={t('files.preview', { name })}
        title={name}
        className={cn(className, 'cursor-zoom-in', look === 'tile' && 'w-14')}
      >
        <FileFace threadId={threadId} file={file} look={look} />
      </DialogTrigger>
      <DialogContent className="w-fit max-w-[calc(100%-2rem)] sm:max-w-[min(64rem,calc(100%-4rem))]">
        <DialogTitle className="truncate pr-8 leading-normal">{name}</DialogTitle>
        <img src={url} alt={name} className="max-h-[75dvh] min-h-0 max-w-full justify-self-center rounded-lg object-contain" />
      </DialogContent>
    </Dialog>
  );
}
