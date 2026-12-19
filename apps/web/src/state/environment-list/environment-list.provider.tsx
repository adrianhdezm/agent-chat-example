import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import type { EnvironmentChanges } from '@cortex/protocol';

import * as api from '~/lib/api';
import { ApiError } from '~/lib/api-error';
import { showError } from '~/lib/error-toast';
import { EnvironmentListActionsContext, EnvironmentListContext } from '~/state/environment-list/environment-list.context';
import { emptyEnvironmentList, environmentListReducer } from '~/state/environment-list/environment-list.reducer';

/** Holds the environments and the requests that change them. */
export function EnvironmentListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(environmentListReducer, emptyEnvironmentList);
  const lastRefreshRef = useRef(0);

  const refresh = useCallback(async () => {
    lastRefreshRef.current += 1;
    const refreshId = lastRefreshRef.current;
    // Answers can come out of order, and only the latest request's counts.
    const isLatest = (): boolean => refreshId === lastRefreshRef.current;
    try {
      const environments = await api.fetchEnvironments();
      if (isLatest()) {
        dispatch({ type: 'loaded', environments });
      }
    } catch (err) {
      if (isLatest()) {
        console.error('Could not load the environments', err);
        dispatch({ type: 'failed', error: 'Could not load the environments' });
        return false;
      }
    }
    return true;
  }, []);

  const save = useCallback(async (input: EnvironmentChanges, environmentId?: string) => {
    try {
      const environment = await api.saveEnvironment(input, environmentId);
      dispatch({ type: 'saved', environment });
      return environment;
    } catch (err) {
      console.error('Could not save the environment', err);
      return err instanceof ApiError && err.status < 500 ? err.message : 'Could not save the environment';
    }
  }, []);

  const setUp = useCallback(async (environmentId: string) => {
    try {
      const environment = await api.setUpEnvironment(environmentId);
      dispatch({ type: 'saved', environment });
    } catch (err) {
      console.error('Could not set up the environment', err);
      showError('Could not set up the environment');
    }
  }, []);

  const actions = useMemo(() => ({ refresh, save, setUp }), [refresh, save, setUp]);

  return (
    <EnvironmentListContext value={state}>
      <EnvironmentListActionsContext value={actions}>{children}</EnvironmentListActionsContext>
    </EnvironmentListContext>
  );
}
