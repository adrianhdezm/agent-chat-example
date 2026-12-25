import { useCallback, useEffect, useReducer, useRef } from 'react';

import type { FolderListing } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { reasonOf } from '~/lib/http-error';
import { FolderService } from '~/services/folder.service';

/** The folder the user is in as they look for one. */
export interface FolderListingState {
  /** Null until the first is read. It stays while the next is read, and when that cannot be. */
  readonly listing: FolderListing | null;
  readonly isLoading: boolean;
  readonly error: string | null;
}

export type FolderListingAction =
  | { readonly type: 'opening' }
  | { readonly type: 'opened'; readonly listing: FolderListing }
  | { readonly type: 'refused'; readonly error: string };

export const noFolderListing: FolderListingState = { listing: null, isLoading: true, error: null };

export function folderListingReducer(state: FolderListingState, action: FolderListingAction): FolderListingState {
  switch (action.type) {
    case 'opening':
      return { ...state, isLoading: true };
    case 'opened':
      return { listing: action.listing, isLoading: false, error: null };
    case 'refused':
      return { ...state, isLoading: false, error: action.error };
  }
}

const folderService = new FolderService();

export interface OpenFolder extends FolderListingState {
  /** Goes to a folder. Of several asked for at once, the last counts. */
  readonly open: (folder: string) => Promise<void>;
}

/** The folders on the computer the server runs on, one at a time, from `start` on. */
export function useFolderListing(start: string): OpenFolder {
  const [state, dispatch] = useReducer(folderListingReducer, noFolderListing);
  const lastRef = useRef(0);
  // Only where it begins: the folder that is chosen changes what is given here.
  const startRef = useRef(start);

  const open = useCallback(async (folder: string): Promise<void> => {
    lastRef.current += 1;
    const id = lastRef.current;
    dispatch({ type: 'opening' });
    let ended: FolderListingAction;
    try {
      ended = { type: 'opened', listing: await folderService.list(folder) };
    } catch (err) {
      console.error('Could not look into a folder', err);
      ended = { type: 'refused', error: reasonOf(err, t('repositories.folders.loadError')) };
    }
    if (id === lastRef.current) {
      dispatch(ended);
    }
  }, []);

  useEffect(() => {
    void open(startRef.current);
  }, [open]);

  return { ...state, open };
}
