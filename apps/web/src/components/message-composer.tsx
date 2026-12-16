import { ArrowUpIcon, SquareIcon } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, type SubmitEvent, useEffect, useId, useReducer, useRef } from 'react';

import { MAX_MESSAGE_LENGTH } from '@agent-chat/protocol';

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText, InputGroupTextarea } from '~/components/ui/input-group';
import { useOpenThread } from '~/contexts/open-thread-context';

type DraftAction = { readonly type: 'edited'; readonly text: string } | { readonly type: 'sent' };

function draftReducer(_draft: string, action: DraftAction): string {
  return action.type === 'edited' ? action.text : '';
}

/** Sends the draft, or stops the agent while it works. */
function SendButton({ canSend }: { readonly canSend: boolean }) {
  const { status, isConnected, stop } = useOpenThread();
  const isBusy = status === 'sending' || status === 'working' || status === 'stopping';
  const canStop = isConnected && status !== 'stopping';

  const handleClick = (event: MouseEvent): void => {
    // One button does both, and changes under the pointer: the second click of a double one was not meant for what it is by then.
    if (event.detail > 1) {
      event.preventDefault();
    } else if (isBusy) {
      stop();
    }
  };

  return (
    // Focusable, as the group dims as a whole when anything in it has the `disabled` attribute.
    <InputGroupButton
      type={isBusy ? 'button' : 'submit'}
      size="icon-sm"
      variant="default"
      aria-label={isBusy ? 'Stop' : 'Send'}
      disabled={isBusy ? !canStop : !canSend}
      focusableWhenDisabled
      onClick={handleClick}
      className="ml-auto rounded-full aria-disabled:pointer-events-none aria-disabled:opacity-50"
    >
      {isBusy ? <SquareIcon className="size-3 fill-current" /> : <ArrowUpIcon />}
    </InputGroupButton>
  );
}

/**
 * The message box. Enter sends, Shift+Enter starts a new line, and Escape stops the agent. The next message can be written while
 * the agent works, and sent once it is done. The draft stays in
 * here, so that typing does not render the messages again.
 */
export function MessageComposer() {
  const { status, isConnected, send, stop } = useOpenThread();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tooLongId = useId();
  const content = draft.trim();
  // Said here rather than cut off by `maxLength`, which would drop the end of a pasted text without a word.
  const isTooLong = content.length > MAX_MESSAGE_LENGTH;
  const canSend = isConnected && status === 'idle' && content !== '' && !isTooLong;

  // Ready to type in once the thread is open. On a touch screen this would bring up the keyboard, over the messages.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) {
      inputRef.current?.focus();
    }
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
    if (event.key === 'Escape' && (status === 'sending' || status === 'working')) {
      event.preventDefault();
      stop();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (canSend) {
      send(content);
      dispatch({ type: 'sent' });
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <InputGroup className="rounded-2xl">
        <InputGroupTextarea
          ref={inputRef}
          name="message"
          aria-label="Message"
          aria-invalid={isTooLong}
          aria-describedby={isTooLong ? tooLongId : undefined}
          autoComplete="off"
          value={draft}
          onChange={(event) => {
            dispatch({ type: 'edited', text: event.target.value });
          }}
          onKeyDown={handleKeyDown}
          placeholder={isConnected ? 'Type a message...' : 'Connecting...'}
          disabled={!isConnected}
          className="max-h-[min(15rem,35dvh)] min-h-12 px-3.5 pt-3"
        />
        <InputGroupAddon align="block-end">
          {isTooLong && (
            <InputGroupText id={tooLongId} role="alert" className="text-destructive">
              Too long to send. The limit is {MAX_MESSAGE_LENGTH.toLocaleString('en')} characters.
            </InputGroupText>
          )}
          <SendButton canSend={canSend} />
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
