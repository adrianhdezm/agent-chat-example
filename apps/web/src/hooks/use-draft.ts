import { useReducer } from 'react';

import type { SentMessage, ThreadFile } from '@cortex/protocol';

/** A file in the message box: on its way to the server, there, or refused. */
export interface DraftFile {
  /** Names it in the box, also before the server has it. */
  readonly key: string;
  readonly name: string;
  readonly size: number;
  /** What the server has, once it does. */
  readonly uploaded: ThreadFile | null;
  /** Why the server does not have it, once that failed. */
  readonly error: string | null;
  /** The file to try again with; none for one that would fail again. */
  readonly source: File | null;
}

interface Content {
  readonly text: string;
  readonly files: readonly DraftFile[];
}

interface DraftState extends Content {
  /** How many of the refused messages it has taken back. */
  readonly takenBack: number;
  /** The message taken out of the queue that the box took last, by the id of its `send`: it takes each once. */
  readonly taken: string | null;
  /** What was in the box before that message, while it is edited there. */
  readonly setAside: Content | null;
}

export type DraftAction =
  | { readonly type: 'edited'; readonly text: string }
  | { readonly type: 'sent' }
  | { readonly type: 'refused'; readonly messages: readonly SentMessage[] }
  | { readonly type: 'edit_started'; readonly message: SentMessage }
  | { readonly type: 'files_added'; readonly files: readonly DraftFile[] }
  | { readonly type: 'file_removed'; readonly key: string }
  /** What is known of a file by now: it is there, it failed, or it is tried again. */
  | { readonly type: 'file_changed'; readonly key: string; readonly change: Pick<DraftFile, 'uploaded' | 'error'> };

const NOTHING: Content = { text: '', files: [] };

function toDraftFile(file: ThreadFile): DraftFile {
  return { key: file.id, name: file.filename, size: file.size, uploaded: file, error: null, source: null };
}

/** With a file as it is by now, wherever it is: it can have been set aside while it was on its way. */
function changeFile(draft: DraftState, { key, change }: Extract<DraftAction, { type: 'file_changed' }>): DraftState {
  const changed = (files: readonly DraftFile[]) => files.map((file) => (file.key === key ? { ...file, ...change } : file));
  const { files, setAside } = draft;
  return { ...draft, files: changed(files), setAside: setAside && { ...setAside, files: changed(setAside.files) } };
}

function draftReducer(draft: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'edited':
      return { ...draft, text: action.text };
    case 'sent':
      // What was set aside for a message from the queue comes back once that one is said again.
      return { ...draft, ...(draft.setAside ?? NOTHING), setAside: null };
    case 'refused': {
      // They were written before what is in the box by now, which stays.
      const refused = action.messages.slice(draft.takenBack);
      const texts = [...refused.map(({ content }) => content), draft.text].filter((text) => text.trim() !== '');
      const files = [...refused.flatMap((message) => message.files.map(toDraftFile)), ...draft.files];
      return { ...draft, text: texts.join('\n\n'), files, takenBack: action.messages.length };
    }
    case 'edit_started': {
      const { content, files, commandId } = action.message;
      return {
        ...draft,
        text: content,
        files: files.map(toDraftFile),
        taken: commandId,
        setAside: { text: draft.text, files: draft.files }
      };
    }
    case 'files_added':
      return { ...draft, files: [...draft.files, ...action.files] };
    case 'file_removed':
      return { ...draft, files: draft.files.filter(({ key }) => key !== action.key) };
    case 'file_changed':
      return changeFile(draft, action);
  }
}

interface Draft {
  readonly draft: string;
  /** The files to go with it, in the order they were added. */
  readonly files: readonly DraftFile[];
  /** Those that were set aside with what was written, which go on being uploaded. */
  readonly filesSetAside: readonly DraftFile[];
  /** Whether something was in the box when a message from the queue took its place there, which comes back after. */
  readonly hasSetAside: boolean;
  readonly edit: (text: string) => void;
  /** Empties it, once it is sent, or puts back what was set aside. */
  readonly clear: () => void;
  /** Changes the files, for `useFileUploads`. */
  readonly changeFiles: (action: Extract<DraftAction, { type: 'files_added' | 'file_removed' | 'file_changed' }>) => void;
}

/**
 * What is being written in the message box, with its files. It takes back each message the server refuses, which would be lost
 * otherwise. A message taken out of the queue to be edited has the box to itself: what was in it is set aside, and comes back once
 * that message is sent again.
 */
export function useDraft(refusedMessages: readonly SentMessage[], editedMessage: SentMessage | null): Draft {
  const [{ text, files, takenBack, taken, setAside }, dispatch] = useReducer(draftReducer, {
    ...NOTHING,
    takenBack: 0,
    taken: null,
    setAside: null
  });
  if (refusedMessages.length > takenBack) {
    dispatch({ type: 'refused', messages: refusedMessages });
  }
  if (editedMessage !== null && editedMessage.commandId !== taken) {
    dispatch({ type: 'edit_started', message: editedMessage });
  }
  return {
    draft: text,
    files,
    filesSetAside: setAside?.files ?? NOTHING.files,
    hasSetAside: setAside !== null && (setAside.text.trim() !== '' || setAside.files.length > 0),
    edit: (next) => {
      dispatch({ type: 'edited', text: next });
    },
    clear: () => {
      dispatch({ type: 'sent' });
    },
    changeFiles: dispatch
  };
}
