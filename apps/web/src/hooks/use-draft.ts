import { useEffect, useReducer } from 'react';

import type { SentMessage } from '@cortex/protocol';

import { keepDraft, readDraft } from '~/helpers/draft.helper';

export interface DraftState {
  readonly text: string;
  /** How many of the refused messages it has taken back. */
  readonly takenBack: number;
  /** The message taken out of the queue that the box took last, by the id of its `send`: it takes each once. */
  readonly taken: string | null;
  /** What was in the box before that message, while it is edited there. */
  readonly setAside: string | null;
}

export type DraftAction =
  | { readonly type: 'edited'; readonly text: string }
  | { readonly type: 'sent' }
  | { readonly type: 'refused'; readonly messages: readonly string[] }
  | { readonly type: 'edit_started'; readonly message: SentMessage };

export const emptyDraft: DraftState = { text: '', takenBack: 0, taken: null, setAside: null };

export function draftReducer(draft: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'edited':
      return { ...draft, text: action.text };
    case 'sent':
      // What was set aside for a message from the queue comes back once that one is said again.
      return { ...draft, text: draft.setAside ?? '', setAside: null };
    case 'refused': {
      // They were written before what is in the box by now, which stays.
      const texts = [...action.messages.slice(draft.takenBack), draft.text].filter((text) => text.trim() !== '');
      return { ...draft, text: texts.join('\n\n'), takenBack: action.messages.length };
    }
    case 'edit_started':
      return { ...draft, text: action.message.content, taken: action.message.commandId, setAside: draft.text };
  }
}

/**
 * What would be lost with the box: what is in it, after what was set aside for that. A message taken out of the queue is nowhere else
 * while it is edited, so it is kept too.
 */
export function unsentText({ text, setAside }: Pick<DraftState, 'text' | 'setAside'>): string {
  return [setAside ?? '', text].filter((part) => part.trim() !== '').join('\n\n');
}

interface Draft {
  readonly draft: string;
  /** Whether something was written when a message from the queue took its place in the box, which comes back after. */
  readonly hasSetAside: boolean;
  readonly edit: (text: string) => void;
  /** Empties it, once it is sent, or puts back what was set aside. */
  readonly clear: () => void;
}

/**
 * What is being written in the message box. It takes back each message the server refuses, which would be lost otherwise. A message
 * taken out of the queue to be edited has the box to itself: what was being written is set aside, and comes back once that message is
 * sent again. The browser keeps the draft of each thread, so that it is there again after a reload or a look at another thread.
 */
export function useDraft(threadId: string, refusedMessages: readonly string[], editedMessage: SentMessage | null): Draft {
  const [draft, dispatch] = useReducer(draftReducer, threadId, (id) => ({ ...emptyDraft, text: readDraft(id) }));
  const { text, takenBack, taken, setAside } = draft;
  const unsent = unsentText(draft);

  useEffect(() => {
    keepDraft(threadId, unsent);
  }, [threadId, unsent]);

  if (refusedMessages.length > takenBack) {
    dispatch({ type: 'refused', messages: refusedMessages });
  }
  if (editedMessage !== null && editedMessage.commandId !== taken) {
    dispatch({ type: 'edit_started', message: editedMessage });
  }
  return {
    draft: text,
    hasSetAside: setAside !== null && setAside.trim() !== '',
    edit: (next) => {
      dispatch({ type: 'edited', text: next });
    },
    clear: () => {
      dispatch({ type: 'sent' });
    }
  };
}
