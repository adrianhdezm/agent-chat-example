import type { Project } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** What is lost when a project is deleted, in words. `threads` is how many it has; null when that is not known. */
export function describeLoss({ name }: Pick<Project, 'name'>, threads: number | null): string {
  if (threads === null) {
    return t('projects.lossUncounted', { name });
  }
  return threads === 0 ? t('projects.lossEmpty', { name }) : t('projects.loss', { name, count: threads });
}
