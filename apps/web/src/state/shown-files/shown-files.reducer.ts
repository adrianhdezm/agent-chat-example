import type { ThreadFile } from '@cortex/protocol';

/** The files of the open thread that are looked at, beside its messages: those of one message, or one of the message box. */
export interface ShownFilesState {
  /** The thread they are of; null while none is open. */
  readonly threadId: string | null;
  /** None while nothing is shown. */
  readonly files: readonly ThreadFile[];
  /** Whether they went with a message, which can leave the thread with them. */
  readonly areSent: boolean;
}

export type ShownFilesAction =
  | { readonly type: 'thread_opened'; readonly threadId: string | null }
  | { readonly type: 'shown'; readonly files: readonly ThreadFile[]; readonly areSent: boolean }
  | { readonly type: 'hidden' };

export const noShownFiles: ShownFilesState = { threadId: null, files: [], areSent: false };

export function shownFilesReducer(state: ShownFilesState, action: ShownFilesAction): ShownFilesState {
  switch (action.type) {
    case 'thread_opened':
      return action.threadId === state.threadId ? state : { ...noShownFiles, threadId: action.threadId };
    case 'shown':
      return { ...state, files: action.files, areSent: action.areSent };
    case 'hidden':
      return state.files.length === 0 ? state : { ...state, files: [] };
  }
}
