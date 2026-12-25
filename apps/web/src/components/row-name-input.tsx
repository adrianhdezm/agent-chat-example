import { type FocusEvent, type KeyboardEvent, type ReactNode, useCallback, useRef } from 'react';

import { t } from '~/i18n/i18n';

interface RowNameInputProps {
  /** The name it has: a thread's title, or a project's name. */
  readonly name: string;
  readonly maxLength: number;
  /** Saves the name, and settles once it is saved or could not be. */
  readonly onRename: (name: string) => Promise<unknown>;
  /** Called once the name is saved or left as it was. */
  readonly onClose: () => void;
  /** What the row shows before the name. */
  readonly children?: ReactNode;
}

/**
 * The name of a thread or a project, to change where its row in the sidebar shows it. Enter saves it, and so does leaving the field; Escape leaves it as it was.
 * When it cannot be saved, the field closes too, on the name it had.
 */
export function RowNameInput({ name, maxLength, onRename, onClose, children }: RowNameInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isSavingRef = useRef(false);

  // As it appears, and not in the menu's `finalFocus`: that comes once the menu has faded out, and what is typed until then would be lost.
  const attach = useCallback((input: HTMLInputElement | null) => {
    inputRef.current = input;
    input?.focus();
    input?.select();
  }, []);

  const save = async (): Promise<void> => {
    // Enter and then leaving the field, or Enter twice, is one name to save.
    if (isSavingRef.current) {
      return;
    }
    const typed = inputRef.current?.value.trim() ?? '';
    // Nothing is left without a name, and there is nothing to ask the server when it has this one.
    if (typed === '' || typed === name) {
      onClose();
      return;
    }
    isSavingRef.current = true;
    // Saved or not, the field is done: a name that could not be saved is said in a toast, and the row keeps the one it had.
    await onRename(typed);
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
        name="row-name"
        aria-label={t('common.renameName', { name })}
        autoComplete="off"
        defaultValue={name}
        maxLength={maxLength}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="min-w-0 flex-1 bg-transparent text-sm outline-hidden"
      />
    </div>
  );
}
