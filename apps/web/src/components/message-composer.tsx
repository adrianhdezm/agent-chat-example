import { ArrowUpIcon, SquareIcon } from 'lucide-react';
import { type KeyboardEvent, type SubmitEvent, useState } from 'react';

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '~/components/ui/input-group';

interface MessageComposerProps {
  readonly isConnected: boolean;
  /** Whether the agent is on a turn, when there is nothing to send and Stop takes Send's place. */
  readonly isReplying: boolean;
  /** Whether the agent is free to take a message; typing the next one is always possible. */
  readonly canSend: boolean;
  /** Whether there is something to stop: the turn, or a background command that outlived it. */
  readonly canStop: boolean;
  readonly onSend: (content: string) => void;
  readonly onStop: () => void;
}

/** The message box: Enter sends, Shift+Enter starts a new line. */
export function MessageComposer({ isConnected, isReplying, canSend, canStop, onSend, onStop }: MessageComposerProps) {
  const [draft, setDraft] = useState('');
  const content = draft.trim();
  const isSendable = canSend && content !== '';

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (isSendable) {
      onSend(content);
      setDraft('');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While composing (Japanese, Chinese, accents), Enter picks the suggestion instead.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl px-4 pb-4">
      <InputGroup>
        <InputGroupTextarea
          name="message"
          aria-label="Message"
          autoComplete="off"
          rows={1}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={isConnected ? 'Type a message...' : 'Connecting...'}
          className="max-h-48 min-h-11 px-3 py-3"
        />
        <InputGroupAddon align="inline-end" className="self-end">
          {(isReplying || canStop) && (
            <InputGroupButton variant="outline" size="icon-sm" aria-label="Stop" disabled={!canStop} onClick={onStop}>
              <SquareIcon className="fill-current" />
            </InputGroupButton>
          )}
          {!isReplying && (
            <InputGroupButton type="submit" variant="default" size="icon-sm" aria-label="Send" disabled={!isSendable}>
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
