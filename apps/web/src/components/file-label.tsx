import { FileIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { fileKind, formatFileSize } from '~/helpers/thread-file.helper';
import { cn } from '~/lib/utils';

interface FileLabelProps {
  readonly name: string;
  readonly size: number;
  /** In place of the icon, as while the file is on its way. */
  readonly icon?: ReactNode;
  /** In place of what kind of file it is and how large. */
  readonly note?: ReactNode;
  readonly className?: string | undefined;
}

/** A file in words: its name, what kind it is and how large. */
export function FileLabel({ name, size, icon = <FileIcon />, note, className }: FileLabelProps) {
  const kind = fileKind(name);
  return (
    <span
      className={cn(
        'flex h-full w-52 min-w-0 items-center gap-2.5 px-3 text-left text-sm [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
        className
      )}
    >
      {icon}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-foreground" title={name}>
          {name}
        </span>
        <span className="truncate text-xs font-normal text-muted-foreground">
          {note ?? `${kind === null ? '' : `${kind} · `}${formatFileSize(size)}`}
        </span>
      </span>
    </span>
  );
}
