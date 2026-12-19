import { showError } from '~/lib/error-toast';

/** A list that is read from a server, and can be read again. */
export interface RefreshableList {
  readonly status: 'loading' | 'ready' | 'failed';
  /** Whether it could be read. */
  readonly refresh: () => Promise<boolean>;
}

/**
 * Reads the lists again, and says so once when some could not be, however many: they tend to fail together. One that was never loaded
 * says it where it would be.
 */
export async function refreshLists(lists: readonly RefreshableList[]): Promise<void> {
  const outcomes = await Promise.all(lists.map(({ refresh }) => refresh()));
  const outdated = lists.filter(({ status }, index) => status === 'ready' && outcomes[index] === false);
  if (outdated.length > 0) {
    showError('Could not refresh the lists', {
      description: 'What they show may be out of date.',
      onRetry: () => void refreshLists(outdated)
    });
  }
}
