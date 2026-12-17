import { useReducer } from 'react';

interface DraftState {
  readonly text: string;
  /** How many of the refused messages it has taken back. */
  readonly takenBack: number;
}

type DraftAction =
  | { readonly type: 'edited'; readonly text: string }
  | { readonly type: 'sent' }
  | { readonly type: 'refused'; readonly messages: readonly string[] };

function draftReducer(draft: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'edited':
      return { ...draft, text: action.text };
    case 'sent':
      return { ...draft, text: '' };
    case 'refused': {
      // They were written before what is in the box by now, which stays.
      const texts = [...action.messages.slice(draft.takenBack), draft.text].filter((text) => text.trim() !== '');
      return { text: texts.join('\n\n'), takenBack: action.messages.length };
    }
  }
}

interface Draft {
  readonly draft: string;
  readonly edit: (text: string) => void;
  /** Empties it, once it is sent. */
  readonly clear: () => void;
}

/** What is being written in the message box. It takes back each message the server refuses, which would be lost otherwise. */
export function useDraft(refusedMessages: readonly string[]): Draft {
  const [{ text, takenBack }, dispatch] = useReducer(draftReducer, { text: '', takenBack: 0 });
  if (refusedMessages.length > takenBack) {
    dispatch({ type: 'refused', messages: refusedMessages });
  }
  return {
    draft: text,
    edit: (next) => {
      dispatch({ type: 'edited', text: next });
    },
    clear: () => {
      dispatch({ type: 'sent' });
    }
  };
}
