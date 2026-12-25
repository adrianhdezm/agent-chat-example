import { CircleAlertIcon, LoaderCircleIcon, RotateCcwIcon, XIcon } from 'lucide-react';

import { FileLabel } from '~/components/file-label';
import { FileTile } from '~/components/file-tile';
import { Button } from '~/components/ui/button';
import { InputGroupAddon } from '~/components/ui/input-group';
import type { DraftFile } from '~/hooks/use-draft';

interface DraftFilesProps {
  readonly threadId: string;
  readonly files: readonly DraftFile[];
  readonly onRetry: (file: DraftFile) => void;
  readonly onRemove: (file: DraftFile) => void;
}

/** A file that the server does not have: on its way there, or why it did not get there. */
function PendingTile({ file, onRetry }: { readonly file: DraftFile; readonly onRetry: (file: DraftFile) => void }) {
  const { name, size, error, source } = file;
  if (error === null) {
    return (
      <div role="status" className="h-14 rounded-xl border bg-background">
        <FileLabel name={name} size={size} icon={<LoaderCircleIcon className="animate-spin" />} note="Uploading…" />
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
          aria-label={`Try ${name} again`}
          onClick={() => {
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

/** The files that will go with the message that is written, over it in the message box: each to be looked at, and to be removed. */
export function DraftFiles({ threadId, files, onRetry, onRemove }: DraftFilesProps) {
  return (
    <InputGroupAddon align="block-start" className="cursor-default">
      {/* The padding is for the buttons, which stand out over the corners of the files. */}
      <ul aria-label="Attached files" className="flex max-h-40 w-full flex-wrap gap-2.5 overflow-y-auto pt-2 pr-2">
        {files.map((file) => (
          <li key={file.key} className="relative max-w-full">
            {file.uploaded === null ? <PendingTile file={file} onRetry={onRetry} /> : <FileTile threadId={threadId} file={file.uploaded} />}
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={`Remove ${file.name}`}
              onClick={() => {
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
