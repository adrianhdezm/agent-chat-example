import { type Dispatch, useCallback, useRef } from 'react';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';

interface ListRefresh {
  /** Reads the list, keeping only the latest answer. */
  readonly refresh: () => Promise<ActionResult>;
  /** Says that this client changed the list, so that an answer read while it did is read again. */
  readonly markChanged: () => void;
}

/**
 * How a list slice reads its list: `load` asks the server and gives the action that puts the answer in. Answers can come out of
 * order, and only the latest request's counts; one read while the list was changed here may miss the change, or undo it, and is read
 * again. `load` must stay the same function.
 */
export function useListRefresh<Loaded>(
  load: () => Promise<Loaded>,
  dispatch: Dispatch<Loaded | { readonly type: 'failed'; readonly error: string }>,
  failure: string
): ListRefresh {
  const lastRefreshRef = useRef(0);
  const changesRef = useRef(0);

  const refresh = useCallback(async () => {
    lastRefreshRef.current += 1;
    const refreshId = lastRefreshRef.current;
    const isLatest = (): boolean => refreshId === lastRefreshRef.current;
    try {
      let loaded;
      let changes;
      do {
        changes = changesRef.current;
        loaded = await load();
      } while (isLatest() && changes !== changesRef.current);
      if (isLatest()) {
        dispatch(loaded);
      }
    } catch (err) {
      // A later request has the answer that counts.
      if (!isLatest()) {
        return succeeded();
      }
      console.error(failure, err);
      dispatch({ type: 'failed', error: failure });
      return failed(failure);
    }
    return succeeded();
  }, [load, dispatch, failure]);

  const markChanged = useCallback(() => {
    changesRef.current += 1;
  }, []);

  return { refresh, markChanged };
}
