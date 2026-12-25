import { useEffect, useReducer } from 'react';

import type { SentMessage, ThreadFile } from '@cortex/protocol';

import { type KeptDraft, keepDraft, readDraft } from '~/helpers/thread-store.helper';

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

export interface DraftState extends Content {
  /** How many of the refused messages it has taken back. */
  readonly takenBack: number;
  /** The message taken out of the queue that the box took last, by the id of its `send`: it takes each once. */
  readonly taken: string | null;
  /** What was in the box before that message, while it is edited there. */
  readonly setAside: Content | null;
  /** Which of the earlier messages is in the box, while it is there as it was said; null once it is changed, as it is a draft then. */
  readonly recalled: number | null;
}

export type DraftAction =
  | { readonly type: 'edited'; readonly text: string }
  /** Goes one step back or forward through the messages that were sent, the oldest first. */
  | { readonly type: 'recalled'; readonly messages: readonly string[]; readonly step: -1 | 1 }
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

export const emptyDraft: DraftState = { ...NOTHING, takenBack: 0, taken: null, setAside: null, recalled: null };

/** What is written in the box and was not sent: an earlier message that was only looked at was. */
function unsentInBox({ text, recalled }: Pick<DraftState, 'text' | 'recalled'>): string {
  return recalled === null ? text : '';
}

function recall(draft: DraftState, messages: readonly string[], step: -1 | 1): DraftState {
  const at = (draft.recalled ?? messages.length) + step;
  if (at < 0) {
    return draft;
  }
  const message = messages[at];
  // After the last one comes the empty box it began with.
  return message === undefined ? { ...draft, text: '', recalled: null } : { ...draft, text: message, recalled: at };
}

export function draftReducer(draft: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'edited':
      return { ...draft, text: action.text, recalled: null };
    case 'recalled':
      return recall(draft, action.messages, action.step);
    case 'sent':
      // What was set aside for a message from the queue comes back once that one is said again.
      return { ...draft, ...(draft.setAside ?? NOTHING), setAside: null, recalled: null };
    case 'refused': {
      // They were written before what is in the box by now, which stays.
      const refused = action.messages.slice(draft.takenBack);
      const texts = [...refused.map(({ content }) => content), unsentInBox(draft)].filter((text) => text.trim() !== '');
      const files = [...refused.flatMap((message) => message.files.map(toDraftFile)), ...draft.files];
      return { ...draft, text: texts.join('\n\n'), files, takenBack: action.messages.length, recalled: null };
    }
    case 'edit_started': {
      const { content, files, commandId } = action.message;
      return {
        ...draft,
        text: content,
        files: files.map(toDraftFile),
        taken: commandId,
        setAside: { text: unsentInBox(draft), files: draft.files },
        recalled: null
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

/**
 * What would be lost with the box: what is in it, after what was set aside for that. A message taken out of the queue is nowhere else
 * while it is edited, so it is kept too. Of the files, those the server has: the others are nowhere yet.
 */
export function unsentIn(draft: DraftState): KeptDraft {
  const { text, files } = draft.setAside ?? NOTHING;
  return {
    text: [text, unsentInBox(draft)].filter((part) => part.trim() !== '').join('\n\n'),
    files: [...files, ...draft.files].flatMap(({ uploaded }) => uploaded ?? [])
  };
}

/** The draft as it is when the thread is opened: what was kept of it. */
function openedDraft(threadId: string): DraftState {
  const { text, files } = readDraft(threadId);
  return { ...emptyDraft, text, files: files.map(toDraftFile) };
}

interface Draft {
  readonly draft: string;
  /** The files to go with it, in the order they were added. */
  readonly files: readonly DraftFile[];
  /** Whether something was in the box when a message from the queue took its place there, which comes back after. */
  readonly hasSetAside: boolean;
  /** Whether an earlier message is in the box, as it was said. */
  readonly isRecalled: boolean;
  readonly edit: (text: string) => void;
  /** Puts the message before or after the one in the box there, of those that were sent. */
  readonly recall: (messages: readonly string[], step: -1 | 1) => void;
  /** Empties it, once it is sent, or puts back what was set aside. */
  readonly clear: () => void;
  /** Changes the files, for `useFileUploads`. */
  readonly changeFiles: (action: Extract<DraftAction, { type: 'files_added' | 'file_removed' | 'file_changed' }>) => void;
}

/**
 * What is being written in the message box, with its files. It takes back each message the server refuses, which would be lost
 * otherwise. A message taken out of the queue to be edited has the box to itself: what was in it is set aside, and comes back once
 * that message is sent again. The browser keeps the draft of each thread, with the files the server has by then, so that it is there
 * again after a reload or a look at another thread.
 */
export function useDraft(threadId: string, refusedMessages: readonly SentMessage[], editedMessage: SentMessage | null): Draft {
  const [draft, dispatch] = useReducer(draftReducer, threadId, openedDraft);
  const { text, files, takenBack, taken, setAside, recalled } = draft;

  useEffect(() => {
    keepDraft(threadId, unsentIn(draft));
  }, [threadId, draft]);

  if (refusedMessages.length > takenBack) {
    dispatch({ type: 'refused', messages: refusedMessages });
  }
  if (editedMessage !== null && editedMessage.commandId !== taken) {
    dispatch({ type: 'edit_started', message: editedMessage });
  }
  return {
    draft: text,
    files,
    hasSetAside: setAside !== null && (setAside.text.trim() !== '' || setAside.files.length > 0),
    isRecalled: recalled !== null,
    edit: (next) => {
      dispatch({ type: 'edited', text: next });
    },
    recall: (messages, step) => {
      dispatch({ type: 'recalled', messages, step });
    },
    clear: () => {
      dispatch({ type: 'sent' });
    },
    changeFiles: dispatch
  };
}
