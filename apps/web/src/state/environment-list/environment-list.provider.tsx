import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import type { EnvironmentChanges } from '@cortex/protocol';

import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { createEnvironment, fetchEnvironments, setUpEnvironment, updateEnvironment } from '~/services/environment.service';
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
      const environments = await fetchEnvironments();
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
      const environment = await (environmentId === undefined ? createEnvironment(input) : updateEnvironment(environmentId, input));
      dispatch({ type: 'saved', environment });
      return environment;
    } catch (err) {
      console.error('Could not save the environment', err);
      return err instanceof HttpError && err.status < 500 ? err.message : 'Could not save the environment';
    }
  }, []);

  const setUp = useCallback(async (environmentId: string) => {
    try {
      const environment = await setUpEnvironment(environmentId);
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
