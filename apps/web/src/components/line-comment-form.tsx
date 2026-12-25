import { type KeyboardEvent, type SubmitEvent, useEffect, useReducer, useRef } from 'react';

import { Button } from '~/components/ui/button';
import { Textarea } from '~/components/ui/textarea';

interface LineCommentFormProps {
  /** Which lines it is of, in words. */
  readonly place: string;
  readonly onCancel: () => void;
  readonly onAdd: (text: string) => void;
}

/** Where a comment on lines of a diff is written, under the last of them. Enter adds it, Shift+Enter starts a new line, and Escape leaves it. */
export function LineCommentForm({ place, onCancel, onAdd }: LineCommentFormProps) {
  const [text, edit] = useReducer((_text: string, next: string) => next, '');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isBlank = text.trim() === '';

  // Asked for, by picking the lines.
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While an input method is composing, Enter picks a word and Escape drops it.
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      // On a phone it would close the changes too.
      event.stopPropagation();
      onCancel();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (!isBlank) {
      onAdd(text.trim());
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 border-y bg-background p-2 font-sans">
      <Textarea
        ref={inputRef}
        name="line-comment"
        aria-label={`Comment on ${place}`}
        autoComplete="off"
        placeholder={`Comment on ${place}...`}
        value={text}
        onChange={(event) => {
          edit(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        className="max-h-40 min-h-14 resize-none"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        {/* `disabled:` does not match a button that can still be focused. */}
        <Button type="submit" size="sm" disabled={isBlank} focusableWhenDisabled className="aria-disabled:opacity-50">
          Comment
        </Button>
      </div>
    </form>
  );
}
