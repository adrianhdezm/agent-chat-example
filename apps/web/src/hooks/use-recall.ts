import type { KeyboardEvent } from 'react';

import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { sentMessagesOf } from '~/state/open-thread/open-thread.selectors';

const STEP: Readonly<Record<string, -1 | 1>> = { ArrowUp: -1, ArrowDown: 1 };

interface RecallOptions {
  /** Whether an earlier message is in the message box, as it was said. */
  readonly isRecalled: boolean;
  /** Puts the message before or after that one in the box, of those that were sent. */
  readonly onRecall: (messages: readonly string[], step: -1 | 1) => void;
}

/**
 * Has the up arrow bring back the messages sent in the open thread, the last one first, and the down arrow go the other way. They do so
 * from an empty box, and for as long as the message is as it was said with the caret at its end: anywhere else they move the caret.
 * What it gives takes a key, and says whether it did.
 */
export function useRecall({ isRecalled, onRecall }: RecallOptions): (event: KeyboardEvent<HTMLTextAreaElement>) => boolean {
  const { entries } = useOpenThread();

  return (event) => {
    const step = STEP[event.key];
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const isAtEnd = selectionStart === value.length && selectionEnd === value.length;
    const hasModifier = event.shiftKey || event.altKey || event.ctrlKey || event.metaKey;
    if (step === undefined || hasModifier || !isAtEnd || !(isRecalled || (value === '' && step === -1))) {
      return false;
    }
    event.preventDefault();
    onRecall(sentMessagesOf(entries), step);
    return true;
  };
}
