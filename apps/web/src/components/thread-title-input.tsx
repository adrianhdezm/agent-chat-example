import { type FocusEvent, type KeyboardEvent, type ReactNode, useCallback, useRef } from 'react';

import { MAX_TITLE_LENGTH, type Thread } from '@cortex/protocol';

import { useThreadListActions } from '~/state/thread-list/thread-list.context';

interface ThreadTitleInputProps {
  readonly thread: Thread;
  /** Called once the title is saved or left as it was. */
  readonly onClose: () => void;
  /** What the row shows before the title. */
  readonly children?: ReactNode;
}

/**
 * A thread's title, to change where its row shows it. Enter saves it, and so does leaving the field; Escape leaves it as it was.
 * When it cannot be saved, the field closes too, on the title the thread had.
 */
export function ThreadTitleInput({ thread, onClose, children }: ThreadTitleInputProps) {
  const { rename } = useThreadListActions();
  const inputRef = useRef<HTMLInputElement>(null);
  const isSavingRef = useRef(false);

  // As it appears, and not in the menu's `finalFocus`: that comes once the menu has faded out, and what is typed until then would be lost.
  const attach = useCallback((input: HTMLInputElement | null) => {
    inputRef.current = input;
    input?.focus();
    input?.select();
  }, []);

  const save = async (): Promise<void> => {
    // Enter and then leaving the field, or Enter twice, is one title to save.
    if (isSavingRef.current) {
      return;
    }
    const title = inputRef.current?.value.trim() ?? '';
    // A thread is not left without a title, and there is nothing to ask the server when it has this one.
    if (title === '' || title === thread.title) {
      onClose();
      return;
    }
    isSavingRef.current = true;
    // Saved or not, the field is done: a title that could not be saved is said in a toast, and the thread keeps the one it had.
    await rename(thread.id, title);
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    // Enter also ends a composition, as of Japanese: that one is not for saving.
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      void save();
    } else if (event.key === 'Escape') {
      onClose();
    }
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    // The field still has the focus when it is the window that lost it: whoever comes back goes on writing.
    if (document.activeElement !== event.target) {
      void save();
    }
  };

  return (
    <div className="flex h-8 items-center gap-2 rounded-md bg-background px-2 ring-2 ring-sidebar-ring">
      {children}
      <input
        ref={attach}
        type="text"
        name="thread-title"
        aria-label={`Rename ${thread.title}`}
        autoComplete="off"
        defaultValue={thread.title}
        maxLength={MAX_TITLE_LENGTH}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="min-w-0 flex-1 bg-transparent text-sm outline-hidden"
      />
    </div>
  );
}
