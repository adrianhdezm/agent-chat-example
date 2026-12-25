import { t } from '~/i18n/i18n';
import type { ActionResult } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';

/** A list that is read from a server, and can be read again. */
export interface RefreshableList {
  readonly status: 'loading' | 'ready' | 'failed';
  readonly refresh: () => Promise<ActionResult>;
}

/** The lists shown that could not be read again, which the one toast's Retry reads again. */
const outdated = new Set<RefreshableList['refresh']>();

/**
 * Reads a list again, and says so when it could not, once however many lists failed: they tend to fail together, and the one toast
 * tries them all again. One that was never loaded says it where it would be.
 */
export async function refreshList({ status, refresh }: RefreshableList): Promise<void> {
  const result = await refresh();
  if (result.ok) {
    outdated.delete(refresh);
  } else if (status === 'ready') {
    outdated.add(refresh);
    showError(t('threads.refreshError'), {
      description: t('threads.refreshErrorHint'),
      retry: {
        label: t('common.retry'),
        onClick: () => {
          const lists = [...outdated];
          outdated.clear();
          for (const again of lists) {
            void refreshList({ status: 'ready', refresh: again });
          }
        }
      }
    });
  }
}
