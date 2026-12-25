import { DownloadIcon, FileIcon } from 'lucide-react';
import { type RefObject, useReducer, useRef } from 'react';

import type { ThreadFile } from '@cortex/protocol';

import { FileLabel } from '~/components/file-label';
import { buttonVariants } from '~/components/ui/button';
import { DialogContent, DialogTitle } from '~/components/ui/dialog';
import { fileUrl, isPicture } from '~/helpers/thread-file.helper';
import { usePicture } from '~/hooks/use-picture';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

interface FileProps {
  readonly threadId: string;
  readonly file: ThreadFile;
}

function DownloadLink({ threadId, file }: FileProps) {
  const { filename: name } = file;
  return (
    <a
      href={fileUrl(threadId, file)}
      download={name}
      aria-label={t('files.download', { name })}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'text-muted-foreground')}
    >
      <DownloadIcon />
    </a>
  );
}

/** A picture as large as there is room for, and of any other file that it cannot be shown. */
function Preview({ threadId, file }: FileProps) {
  const { isShown, onError } = usePicture(file);
  if (isShown) {
    return (
      <img
        src={fileUrl(threadId, file)}
        alt={file.filename}
        onError={onError}
        className="max-h-full max-w-full rounded-lg object-contain"
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 p-4 text-center text-sm">
      <FileIcon aria-hidden="true" className="size-8 text-muted-foreground" />
      <p className="max-w-full font-medium wrap-anywhere">{file.filename}</p>
      <p className="text-muted-foreground">{t('files.noPreview')}</p>
      <a href={fileUrl(threadId, file)} download={file.filename} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        <DownloadIcon />
        {t('files.downloadIt')}
      </a>
    </div>
  );
}

interface FileRowProps extends FileProps {
  readonly pickedRef: RefObject<HTMLButtonElement | null>;
  readonly isPicked: boolean;
  readonly onPick: (id: string) => void;
}

function FileRow({ threadId, file, pickedRef, isPicked, onPick }: FileRowProps) {
  const { id, filename: name, size } = file;
  const { isShown, onError } = usePicture(file);
  const thumbnail = isShown && (
    <img src={fileUrl(threadId, file)} alt="" onError={onError} loading="lazy" className="-ml-1 size-9 shrink-0 rounded-md object-cover" />
  );
  return (
    <li className={cn('flex h-13 shrink-0 items-center rounded-lg pr-1.5 hover:bg-muted', isPicked && 'bg-muted')}>
      <button
        ref={isPicked ? pickedRef : null}
        type="button"
        aria-label={t('files.preview', { name })}
        aria-current={isPicked}
        onClick={() => {
          onPick(id);
        }}
        className="h-full min-w-0 flex-1 rounded-lg outline-none focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <FileLabel name={name} size={size} className="w-full" {...(thumbnail === false ? {} : { icon: thumbnail })} />
      </button>
      <DownloadLink threadId={threadId} file={file} />
    </li>
  );
}

interface FileViewerProps {
  readonly threadId: string;
  /** At least one. */
  readonly files: readonly [ThreadFile, ...ThreadFile[]];
}

interface FileBrowserProps extends FileViewerProps {
  /** The button of the row that is picked. */
  readonly pickedRef: RefObject<HTMLButtonElement | null>;
}

/** The list, and the file that is picked. It is mounted with the dialog, so each time that opens, the first picture is picked again. */
function FileBrowser({ threadId, files, pickedRef }: FileBrowserProps) {
  const [pickedId, pick] = useReducer((_picked: string | null, next: string) => next, null);
  const picked = files.find(({ id }) => id === pickedId) ?? files.find(isPicture) ?? files[0];
  return (
    <div className="flex min-h-0 min-w-0 flex-col-reverse gap-4 sm:flex-row">
      <ul
        aria-label={t('files.all')}
        className="flex max-h-2/5 shrink-0 scrollbar-thin flex-col gap-1 overflow-y-auto sm:max-h-none sm:w-68"
      >
        {files.map((file) => (
          <FileRow key={file.id} threadId={threadId} file={file} pickedRef={pickedRef} isPicked={file.id === picked.id} onPick={pick} />
        ))}
      </ul>
      <div
        role="region"
        aria-label={picked.filename}
        className="flex min-h-0 min-w-0 flex-1 items-center justify-center rounded-lg bg-muted p-3"
      >
        <Preview threadId={threadId} file={picked} />
      </div>
    </div>
  );
}

/**
 * What the dialog of the files of a message has: all of them in a list, with the one that is picked large beside it, or over it on a
 * phone. One file alone needs no list.
 */
export function FileViewer({ threadId, files }: FileViewerProps) {
  const pickedRef = useRef<HTMLButtonElement>(null);
  const [first] = files;
  if (files.length === 1) {
    return (
      <DialogContent className="w-max max-w-[calc(100%-2rem)] sm:max-w-[min(72rem,calc(100%-4rem))]">
        <div className="flex min-w-0 items-center gap-1 pr-8">
          <DialogTitle className="truncate leading-normal">{first.filename}</DialogTitle>
          <DownloadLink threadId={threadId} file={first} />
        </div>
        <div className="flex max-h-[78dvh] min-h-0 justify-center">
          <Preview threadId={threadId} file={first} />
        </div>
      </DialogContent>
    );
  }
  return (
    // On the picked row, which brings it into sight in a long list.
    <DialogContent
      initialFocus={pickedRef}
      className="h-[85dvh] grid-rows-[auto_minmax(0,1fr)] sm:h-[min(44rem,85dvh)] sm:max-w-[min(68rem,calc(100%-4rem))]"
    >
      <DialogTitle className="leading-normal">{t('common.files', { count: files.length })}</DialogTitle>
      <FileBrowser threadId={threadId} files={files} pickedRef={pickedRef} />
    </DialogContent>
  );
}
