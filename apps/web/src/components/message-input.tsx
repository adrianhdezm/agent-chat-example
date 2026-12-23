import { type KeyboardEvent, useEffect, useRef } from 'react';

import { InputGroupTextarea } from '~/components/ui/input-group';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

interface MessageInputProps {
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly isInvalid: boolean;
  /** The ids of what says something of what is typed, for a screen reader to say there too. */
  readonly describedBy: readonly string[];
  /** The id of the `send` of a message from the queue that was put in to be edited, while one is. */
  readonly editedId: string | undefined;
}

/**
 * Where a message is typed, in the message box. Enter sends, Shift+Enter starts a new line, and Escape stops the agent. It is ready
 * to type in once the thread is open, and again, at the end of the text, when a message from the queue is put in. Without a
 * connection it stays as it is: disabled, it would lose the cursor, and what is typed.
 */
export function MessageInput({ value, onChange, isInvalid, describedBy, editedId }: MessageInputProps) {
  const { status, isConnected } = useOpenThread();
  const { stop } = useOpenThreadActions();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // On a touch screen this would bring up the keyboard, over the messages.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) {
      inputRef.current?.focus();
    }
  }, []);

  // Asked for, with Edit: ready to go on where the message ends, on any screen.
  useEffect(() => {
    const input = inputRef.current;
    if (editedId !== undefined && input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, [editedId]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While an input method is composing, Enter picks a word and Escape drops it.
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
    if (event.key === 'Escape' && (status === 'sending' || status === 'working')) {
      event.preventDefault();
      stop();
    }
  };

  return (
    <InputGroupTextarea
      ref={inputRef}
      name="message"
      aria-label="Message"
      aria-invalid={isInvalid}
      aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(' ')}
      autoComplete="off"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={handleKeyDown}
      placeholder={isConnected ? 'Type a message...' : 'Connecting...'}
      className="max-h-[min(15rem,35dvh)] min-h-12 px-3.5 pt-3"
    />
  );
}
