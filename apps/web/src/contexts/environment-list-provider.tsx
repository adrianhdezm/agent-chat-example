import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import { EnvironmentListContext } from '~/contexts/environment-list-context';
import * as api from '~/lib/api';
import { emptyEnvironmentList, environmentListReducer } from '~/lib/environment-list';

/** Holds the environments. */
export function EnvironmentListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(environmentListReducer, emptyEnvironmentList);
  const lastRefreshRef = useRef(0);

  const refresh = useCallback(async () => {
    lastRefreshRef.current += 1;
    const refreshId = lastRefreshRef.current;
    try {
      const environments = await api.fetchEnvironments();
      // Answers can come out of order, and only the latest request's counts.
      if (refreshId === lastRefreshRef.current) {
        dispatch({ type: 'loaded', environments });
      }
    } catch (err) {
      // Nothing to say on the screen: a thread starts in the default one all the same.
      console.error('Could not load the environments', err);
    }
  }, []);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);

  return <EnvironmentListContext value={value}>{children}</EnvironmentListContext>;
}
