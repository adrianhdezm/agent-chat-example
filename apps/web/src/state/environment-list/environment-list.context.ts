import type { Environment, EnvironmentChanges } from '@cortex/protocol';

import { createStateContext } from '~/state/create-state-context';
import type { EnvironmentListState } from '~/state/environment-list/environment-list.reducer';

/** What changes the environments. The same functions for as long as the provider is there. */
export interface EnvironmentListActions {
  /** Reads the environments. False when it could not. */
  readonly refresh: () => Promise<boolean>;
  /** Creates an environment, or changes the one with the id. Says why when it could not. */
  readonly save: (input: EnvironmentChanges, environmentId?: string) => Promise<Environment | string>;
  /** Tries the setup of an environment again. */
  readonly setUp: (environmentId: string) => Promise<void>;
}

/** The environments, from the nearest `EnvironmentListProvider`. */
export const [EnvironmentListContext, useEnvironmentList] = createStateContext<EnvironmentListState>(
  'useEnvironmentList',
  'EnvironmentListProvider'
);

/** What changes them, from the same provider. */
export const [EnvironmentListActionsContext, useEnvironmentListActions] = createStateContext<EnvironmentListActions>(
  'useEnvironmentListActions',
  'EnvironmentListProvider'
);
