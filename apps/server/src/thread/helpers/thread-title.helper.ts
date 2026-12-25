import type { SentMessage } from '@cortex/protocol';

import { TITLE_LENGTH } from '../thread.constants.ts';

/** The title of a thread that was given none, from its first message: what it says, or the names of its files when it says nothing. */
export function titleFrom({ content, files }: Pick<SentMessage, 'content' | 'files'>): string {
  const title = content === '' ? files.map(({ filename }) => filename).join(', ') : content;
  return title.length > TITLE_LENGTH ? `${title.slice(0, TITLE_LENGTH)}...` : title;
}
