import { type Dispatch, useCallback } from 'react';

import type { HarnessChanges, HarnessId } from '@cortex/protocol';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { reasonOf } from '~/lib/http-error';
import { HarnessService } from '~/services/harness.service';
import type { AgentListAction } from '~/state/agent-list/agent-list.reducer';

const harnessService = new HarnessService();

/** The action that picks a default of the harnesses, which come with the agents. It shows why it failed: a setting has no form to say it. */
export function useHarnessChange(
  dispatch: Dispatch<AgentListAction>,
  markChanged: () => void
): (harnessId: HarnessId, changes: HarnessChanges) => Promise<ActionResult> {
  return useCallback(
    async (harnessId, changes) => {
      try {
        const harnesses = await harnessService.update(harnessId, changes);
        markChanged();
        dispatch({ type: 'harnesses_changed', harnesses });
        return succeeded();
      } catch (err) {
        console.error('Could not save the setting', err);
        const message = reasonOf(err, 'Could not save the setting');
        showError(message);
        return failed(message);
      }
    },
    [dispatch, markChanged]
  );
}
