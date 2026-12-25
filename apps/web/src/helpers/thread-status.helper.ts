import { t } from '~/i18n/i18n';

/** What is folded away with a project, in words: how many threads, and what is going on in them when there is something. */
export function describeHidden(count: number, status: 'working' | 'finished' | null): string {
  const threads = t('threads.hidden', { count });
  if (status === null) {
    return threads;
  }
  return t(status === 'working' ? 'threads.hiddenWorking' : 'threads.hiddenFinished', { threads });
}
