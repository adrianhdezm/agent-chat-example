import { CircleAlertIcon, LoaderCircleIcon, RotateCcwIcon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { FileLabel } from '~/components/file-label';
import { FileTile } from '~/components/file-tile';
import { Button } from '~/components/ui/button';
import { InputGroupAddon } from '~/components/ui/input-group';
import type { DraftFile } from '~/hooks/use-draft';
import { t } from '~/i18n/i18n';
import { useShownFiles, useShownFilesActions } from '~/state/shown-files/shown-files.context';
import { areShown } from '~/state/shown-files/shown-files.selectors';

interface DraftFilesProps {
  readonly threadId: string;
  readonly files: readonly DraftFile[];
  readonly onRetry: (file: DraftFile) => void;
  readonly onRemove: (file: DraftFile) => void;
}

/** Puts the focus of a button that is about to go on the one that removes this file, a file beside it, or on the text after the last. */
function moveFocus(button: HTMLButtonElement, isRemoved: boolean): void {
  const item = button.closest('li');
  const next = isRemoved ? (item?.nextElementSibling ?? item?.previousElementSibling) : item;
  if (next) {
    next.querySelector<HTMLElement>('[data-remove]')?.focus();
  } else if (window.matchMedia('(pointer: fine)').matches) {
    // On a touch screen this would bring up the keyboard.
    button.form?.querySelector('textarea')?.focus();
  }
}

/** A file that the server does not have: on its way there, or why it did not get there. */
function PendingTile({ file, onRetry }: { readonly file: DraftFile; readonly onRetry: (file: DraftFile) => void }) {
  const { name, size, error, source } = file;
  if (error === null) {
    return (
      <div role="status" className="h-14 rounded-xl border bg-background">
        <FileLabel name={name} size={size} icon={<LoaderCircleIcon className="animate-spin" />} note={t('files.uploading')} />
      </div>
    );
  }
  return (
    <div className="flex h-14 items-center rounded-xl border border-destructive/50 bg-destructive/5">
      <FileLabel
        name={name}
        size={size}
        icon={<CircleAlertIcon className="text-destructive!" />}
        note={
          <span role="alert" title={error} className="text-destructive">
            {error}
          </span>
        }
      />
      {source !== null && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('files.tryAgain', { name })}
          onClick={(event) => {
            moveFocus(event.currentTarget, false);
            onRetry(file);
          }}
          className="mr-2"
        >
          <RotateCcwIcon />
        </Button>
      )}
    </div>
  );
}

/**
 * The files that will go with the message that is written, over it in the message box: each to be looked at, and to be removed. They
 * take two lines at most, so that the text and the messages keep their place, and scroll beyond that, to the last one as it is added.
 */
export function DraftFiles({ threadId, files, onRetry, onRemove }: DraftFilesProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const shown = useRef(0);
  const { files: looked } = useShownFiles();
  const { hide } = useShownFilesActions();

  useEffect(() => {
    const list = listRef.current;
    // Not when one is removed: the reader is where that was.
    if (list && files.length > shown.current) {
      list.scrollTop = list.scrollHeight;
    }
    shown.current = files.length;
  }, [files.length]);

  return (
    <InputGroupAddon align="block-start" className="cursor-default">
      {/* As high as two files, the gap between them and the padding, which is for the buttons that stand out over their corners. */}
      <ul
        ref={listRef}
        aria-label={t('files.attached')}
        className="flex max-h-32.5 w-full scroll-fade-y scrollbar-thin flex-wrap gap-2.5 overflow-y-auto pt-2 pr-2"
      >
        {files.map((file) => (
          <li key={file.key} className="relative max-w-full">
            {file.uploaded === null ? <PendingTile file={file} onRetry={onRetry} /> : <FileTile threadId={threadId} file={file.uploaded} />}
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={t('files.remove', { name: file.name })}
              data-remove
              onClick={(event) => {
                moveFocus(event.currentTarget, true);
                if (file.uploaded !== null && areShown({ files: looked }, [file.uploaded])) {
                  hide();
                }
                onRemove(file);
              }}
              // As large under a finger as it can be without covering the picture.
              className="absolute -top-2 -right-2 size-5 rounded-full bg-background shadow-xs after:absolute after:-inset-2 dark:bg-background [&_svg]:size-3"
            >
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
    </InputGroupAddon>
  );
}
