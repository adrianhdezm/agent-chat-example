import { type KeyboardEvent, type SubmitEvent, useEffect, useRef } from 'react';

import { Button } from '~/components/ui/button';
import { Textarea } from '~/components/ui/textarea';
import { type CommentDraft, describeLines } from '~/helpers/line-comment.helper';
import { t } from '~/i18n/i18n';
import { useLineComments, useLineCommentsActions } from '~/state/line-comments/line-comments.context';

interface LineCommentFormProps {
  readonly draft: CommentDraft;
  /** Called once it is added or dropped, which takes the form away: the focus would be nowhere. */
  readonly onClose: () => void;
}

/** Where a comment on lines of a diff is written: under the last of them, or under the changes once those lines are gone. Enter adds it, Shift+Enter starts a new line, and Escape leaves it. */
export function LineCommentForm({ draft, onClose }: LineCommentFormProps) {
  const { isJustPicked } = useLineComments();
  const { editDraft, dropDraft, addDraft } = useLineCommentsActions();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const place = describeLines(draft);
  const isBlank = draft.text.trim() === '';

  // Asked for, by picking the lines. One that was kept is not, and leaves the focus where it is.
  useEffect(() => {
    if (isJustPicked) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [isJustPicked]);

  const cancel = (): void => {
    dropDraft();
    onClose();
  };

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
      cancel();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (!isBlank) {
      addDraft();
      onClose();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 border-y bg-background p-2 font-sans">
      <Textarea
        ref={inputRef}
        name="line-comment"
        aria-label={t('comments.on', { place })}
        autoComplete="off"
        placeholder={t('comments.placeholder', { place })}
        value={draft.text}
        onChange={(event) => {
          editDraft(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        className="max-h-40 min-h-14 resize-none"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={cancel}>
          {t('common.cancel')}
        </Button>
        {/* `disabled:` does not match a button that can still be focused. */}
        <Button type="submit" size="sm" disabled={isBlank} focusableWhenDisabled className="aria-disabled:opacity-50">
          {t('comments.add')}
        </Button>
      </div>
    </form>
  );
}
