import { FileIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { FileViewer } from '~/components/file-viewer';
import { Dialog, DialogTrigger } from '~/components/ui/dialog';
import { fileUrl } from '~/helpers/thread-file.helper';
import { usePicture } from '~/hooks/use-picture';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

const BASE_CLASS =
  'block overflow-hidden border bg-background text-left outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const CHIP_CLASS =
  'flex h-7 max-w-60 items-center gap-1.5 rounded-lg px-2 text-sm [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';

interface FileTileProps {
  readonly threadId: string;
  readonly file: ThreadFile;
  /** Whether it went with a message: it is a chip of one line there, and a tile in the message box, where a picture is all picture. */
  readonly isSent?: boolean;
}

/** A file the server has: a picture opens large, and any other is downloaded. */
export function FileTile({ threadId, file, isSent = false }: FileTileProps) {
  const { filename: name, size } = file;
  const { isShown, onError } = usePicture(file);
  const url = fileUrl(threadId, file);
  const className = cn(BASE_CLASS, isSent ? CHIP_CLASS : 'h-14 rounded-xl');
  const chipName = <span className="truncate">{name}</span>;

  if (!isShown) {
    return (
      <a href={url} download={name} title={name} aria-label={t('files.download', { name })} className={className}>
        {isSent ? (
          <>
            <FileIcon />
            {chipName}
          </>
        ) : (
          <FileLabel name={name} size={size} />
        )}
      </a>
    );
  }
  return (
    <Dialog>
      <DialogTrigger aria-label={t('files.preview', { name })} title={name} className={cn(className, 'cursor-zoom-in', !isSent && 'w-14')}>
        <img
          src={url}
          alt=""
          onError={onError}
          className={isSent ? 'size-4.5 shrink-0 rounded-sm object-cover' : 'size-full object-cover'}
        />
        {isSent && chipName}
      </DialogTrigger>
      <FileViewer threadId={threadId} files={[file]} />
    </Dialog>
  );
}
