import { DEFAULT_TITLE, type Thread } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** What a thread is called on the screen. One that nobody named yet has a title of the server's, which is said in the language that is shown. */
export function titleOf({ title }: Pick<Thread, 'title'>): string {
  return title === DEFAULT_TITLE ? t('threads.untitled') : title;
}
