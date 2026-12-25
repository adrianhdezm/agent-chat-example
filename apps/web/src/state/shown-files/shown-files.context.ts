import type { ThreadFile } from '@cortex/protocol';

import { createStateContext } from '~/state/create-state-context';
import type { ShownFilesState } from '~/state/shown-files/shown-files.reducer';

/** What shows files and hides them again. The same functions all along. */
export interface ShownFilesActions {
  /** Shows them in place of any others. `areSent` says that they went with a message. */
  readonly show: (files: readonly ThreadFile[], options: { readonly areSent: boolean }) => void;
  readonly hide: () => void;
}

/** The files that are looked at, from the nearest `ShownFilesProvider`. */
export const [ShownFilesContext, useShownFiles] = createStateContext<ShownFilesState>('useShownFiles', 'ShownFilesProvider');

/** What shows and hides them, from the same provider. */
export const [ShownFilesActionsContext, useShownFilesActions] = createStateContext<ShownFilesActions>(
  'useShownFilesActions',
  'ShownFilesProvider'
);
