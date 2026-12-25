import { FileIcon } from 'lucide-react';

import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { fileUrl, isPicture } from '~/helpers/thread-file.helper';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { useShownFiles, useShownFilesActions } from '~/state/shown-files/shown-files.context';
import { areShown } from '~/state/shown-files/shown-files.selectors';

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

/** A file the server has: a picture is shown large beside the messages, and any other is downloaded. */
export function FileTile({ threadId, file, isSent = false }: FileTileProps) {
  const { filename: name, size } = file;
  const shown = useShownFiles();
  const { show, hide } = useShownFilesActions();
  const url = fileUrl(threadId, file);
  const className = cn(BASE_CLASS, isSent ? CHIP_CLASS : 'h-14 rounded-xl');
  const chipName = <span className="truncate">{name}</span>;

  if (!isPicture(file)) {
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
  const isShown = areShown(shown, [file]);
  return (
    <button
      type="button"
      aria-label={t('files.preview', { name })}
      aria-expanded={isShown}
      title={name}
      onClick={() => {
        if (isShown) {
          hide();
        } else {
          show([file], { areSent: isSent });
        }
      }}
      className={cn(className, !isSent && 'w-14')}
    >
      <img src={url} alt="" className={isSent ? 'size-4.5 shrink-0 rounded-sm object-cover' : 'size-full object-cover'} />
      {isSent && chipName}
    </button>
  );
}
