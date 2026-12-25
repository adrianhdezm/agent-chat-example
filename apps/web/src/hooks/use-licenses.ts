import { useCallback, useEffect, useReducer } from 'react';

import type { Licenses } from '@cortex/protocol';

import { LicenseService } from '~/services/license.service';

type LicensesState =
  { readonly status: 'loading' | 'failed'; readonly licenses: null } | { readonly status: 'ready'; readonly licenses: Licenses };

type LicensesAction = { readonly type: 'loaded'; readonly licenses: Licenses } | { readonly type: 'failed' };

function licensesReducer(_state: LicensesState, action: LicensesAction): LicensesState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', licenses: action.licenses };
    case 'failed':
      return { status: 'failed', licenses: null };
  }
}

const licenseService = new LicenseService();

/** The license of Cortex and those of the packages it uses, read as they are first shown. */
export function useLicenses(): LicensesState & { readonly retry: () => Promise<void> } {
  const [state, dispatch] = useReducer(licensesReducer, { status: 'loading', licenses: null });

  const load = useCallback(async (): Promise<void> => {
    try {
      const licenses = await licenseService.read();
      dispatch({ type: 'loaded', licenses });
    } catch (err) {
      console.error('Could not load the licenses', err);
      dispatch({ type: 'failed' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, retry: load };
}
