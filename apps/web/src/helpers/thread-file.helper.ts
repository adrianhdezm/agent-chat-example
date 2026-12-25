import type { ThreadFile } from '@cortex/protocol';

import { formatNumber } from '~/i18n/format';

/** What a browser shows as a picture. An SVG is one too, and what is in it runs nothing in an `img`. */
const PICTURE_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml']);

/** Whether a file is shown as a picture. */
export function isPicture({ contentType }: Pick<ThreadFile, 'contentType'>): boolean {
  return PICTURE_TYPES.has(contentType);
}

/** Where the server has a file of a thread: to be shown, when it is a picture, and to be downloaded. */
export function fileUrl(threadId: string, { id }: Pick<ThreadFile, 'id'>): string {
  return `/api/threads/${threadId}/files/${id}`;
}

const UNITS = ['kB', 'MB'] as const;

/** How large a file is, as short as tells it from others: `812 B`, `4.2 kB`, `18 MB`. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${formatNumber(bytes)} B`;
  }
  const kilobytes = bytes / 1024;
  // What would round to 1024 kB is a megabyte.
  const [size, unit] = kilobytes < 1023.5 ? [kilobytes, UNITS[0]] : [kilobytes / 1024, UNITS[1]];
  return `${formatNumber(size, { maximumFractionDigits: size < 10 ? 1 : 0 })} ${unit}`;
}

/** What kind of file it is, by the end of its name, such as `PDF`; nothing for one whose name does not say. */
export function fileKind(name: string): string | null {
  const [, ending] = /[^.]\.([a-z0-9]{1,8})$/i.exec(name) ?? [];
  return ending?.toUpperCase() ?? null;
}
