import { TITLE_LENGTH } from '../thread.constants.ts';

/** The title of a thread that was given none, from its first message. */
export function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}
