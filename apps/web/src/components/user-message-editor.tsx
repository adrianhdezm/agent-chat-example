import { type KeyboardEvent, type SubmitEvent, useEffect, useId, useReducer, useRef } from 'react';

import { MAX_MESSAGE_LENGTH, type ThreadFile } from '@cortex/protocol';

import { MessageFiles } from '~/components/message-files';
import { Button } from '~/components/ui/button';
import { Textarea } from '~/components/ui/textarea';
import { t } from '~/i18n/i18n';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

interface UserMessageEditorProps {
  /** The message as it was said. */
  readonly content: string;
  /** The files that go with it, which stay with it. */
  readonly files: readonly ThreadFile[];
  readonly onCancel: () => void;
  /** Called with the message as it is to be said instead. */
  readonly onSave: (content: string) => void;
}

/** What saving does, or why it cannot. Named by the box, so that a screen reader says it there too. */
function EditorNote({ id, isTooLong }: { readonly id: string; readonly isTooLong: boolean }) {
  return isTooLong ? (
    <p id={id} role="alert" className="mr-auto text-xs text-destructive">
      {t('common.tooLongToSend', { limit: MAX_MESSAGE_LENGTH })}
    </p>
  ) : (
    <p id={id} className="mr-auto text-xs text-muted-foreground">
      {t('messages.editNote')}
    </p>
  );
}

/**
 * A message of the user's while it is edited, in place of its bubble. Enter saves, Shift+Enter starts a new line, and Escape leaves
 * the message as it was. Saving sends it as the thread's latest message, also unchanged, which asks the same again: the agent starts
 * again from there, and what followed is taken out. Only between turns, as rewinding is.
 */
export function UserMessageEditor({ content, files, onCancel, onSave }: UserMessageEditorProps) {
  const { status, isConnected } = useOpenThread();
  const [draft, edit] = useReducer((_draft: string, next: string) => next, content);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const noteId = useId();
  const edited = draft.trim();
  const isTooLong = edited.length > MAX_MESSAGE_LENGTH;
  const canSave = isConnected && status === 'idle' && (edited !== '' || files.length > 0) && !isTooLong;

  // Ready to go on typing where the message ends.
  useEffect(() => {
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(input.value.length, input.value.length);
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
      onCancel();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (canSave) {
      onSave(edited);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2">
      {files.length > 0 && <MessageFiles files={files} />}
      <Textarea
        ref={inputRef}
        name="edited-message"
        aria-label={t('common.editMessage')}
        aria-invalid={isTooLong}
        aria-describedby={noteId}
        autoComplete="off"
        value={draft}
        onChange={(event) => {
          edit(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        className="max-h-[40dvh] min-h-12 resize-none rounded-xl bg-muted dark:bg-muted"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <EditorNote id={noteId} isTooLong={isTooLong} />
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        {/* `disabled:` does not match a button that can still be focused. */}
        <Button type="submit" size="sm" disabled={!canSave} focusableWhenDisabled className="aria-disabled:opacity-50">
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}
