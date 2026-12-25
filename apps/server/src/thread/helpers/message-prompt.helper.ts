import type { ThreadFile } from '@cortex/protocol';

import { FILES_TEXT } from '../thread.constants.ts';

/** A file of a message, and where it is on this machine. */
export type PlacedFile = Pick<ThreadFile, 'contentType' | 'size'> & { readonly path: string };

/** A message as an agent is given it: what it says, as it was typed, then where each of its files is. */
export function toPrompt(content: string, files: readonly PlacedFile[]): string {
  if (files.length === 0) {
    return content;
  }
  const list = files.map(({ path, contentType, size }) => `- ${path} (${contentType}, ${String(size)} bytes)`);
  return [...(content === '' ? [] : [content]), [FILES_TEXT, ...list].join('\n')].join('\n\n');
}
