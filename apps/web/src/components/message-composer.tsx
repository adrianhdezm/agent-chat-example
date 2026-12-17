import { ArrowUpIcon, SquareIcon } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, type SubmitEvent, useEffect, useId, useReducer, useRef } from 'react';

import { MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { AgentPicker } from '~/components/agent-picker';
import { BranchPicker } from '~/components/branch-picker';
import { EnvironmentPicker } from '~/components/environment-picker';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText, InputGroupTextarea } from '~/components/ui/input-group';
import { useOpenThread } from '~/contexts/open-thread-context';

type DraftAction = { readonly type: 'edited'; readonly text: string } | { readonly type: 'sent' };

function draftReducer(_draft: string, action: DraftAction): string {
  return action.type === 'edited' ? action.text : '';
}

const BUTTON_CLASS = 'rounded-full aria-disabled:pointer-events-none aria-disabled:opacity-50';

interface ComposerButtonsProps {
  readonly hasDraft: boolean;
  readonly canSend: boolean;
}

/**
 * Send, with Stop beside it while the agent works. Without a draft Stop takes the place of Send, which is otherwise always at the
 * end: a turn that ends under the pointer then leaves nothing there, rather than a Send.
 */
function ComposerButtons({ hasDraft, canSend }: ComposerButtonsProps) {
  const { status, isConnected, stop } = useOpenThread();
  const isBusy = status === 'sending' || status === 'working' || status === 'stopping';
  const canStop = isConnected && status !== 'stopping';
  const isStop = isBusy && !hasDraft;

  const handleClick = (event: MouseEvent): void => {
    // One button does both, and changes under the pointer: the second click of a double one was not meant for what it is by then.
    if (event.detail > 1) {
      event.preventDefault();
    } else if (isStop) {
      stop();
    }
  };

  return (
    <div className="ml-auto flex items-center gap-2 self-end">
      {isBusy && hasDraft && (
        <InputGroupButton
          size="icon-sm"
          variant="outline"
          aria-label="Stop"
          disabled={!canStop}
          focusableWhenDisabled
          onClick={stop}
          className={BUTTON_CLASS}
        >
          <SquareIcon className="size-3 fill-current" />
        </InputGroupButton>
      )}
      {/* Focusable, as the group dims as a whole when anything in it has the `disabled` attribute. */}
      <InputGroupButton
        type={isStop ? 'button' : 'submit'}
        size="icon-sm"
        variant="default"
        aria-label={isStop ? 'Stop' : 'Send'}
        disabled={isStop ? !canStop : !canSend}
        focusableWhenDisabled
        onClick={handleClick}
        className={BUTTON_CLASS}
      >
        {isStop ? <SquareIcon className="size-3 fill-current" /> : <ArrowUpIcon />}
      </InputGroupButton>
    </div>
  );
}

/** What a thread is started with, and cannot change after its first message. */
function ThreadChoices() {
  return (
    <>
      <EnvironmentPicker />
      <BranchPicker />
      <AgentPicker />
    </>
  );
}

/**
 * The message box. Enter sends, Shift+Enter starts a new line, and Escape stops the agent. A message sent while the agent works waits
 * for its turn. Without a connection only sending has to wait: a disabled box would lose the cursor, and what is typed. The draft stays in here, so that typing does not render the messages again.
 */
export function MessageComposer() {
  const { status, isConnected, send, stop } = useOpenThread();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tooLongId = useId();
  const content = draft.trim();
  // Said here rather than cut off by `maxLength`, which would drop the end of a pasted text without a word.
  const isTooLong = content.length > MAX_MESSAGE_LENGTH;
  const canSend = isConnected && status !== 'opening' && content !== '' && !isTooLong;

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
          className="max-h-[min(15rem,35dvh)] min-h-12 px-3.5 pt-3"
        />
        <InputGroupAddon align="block-end">
          {/* On a phone there is no room for all of them in one line, and cut short they say too little. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
            <ThreadChoices />
            {isTooLong && (
              <InputGroupText id={tooLongId} role="alert" className="text-destructive">
                Too long to send. The limit is {MAX_MESSAGE_LENGTH.toLocaleString('en')} characters.
              </InputGroupText>
            )}
          </div>
          <ComposerButtons hasDraft={content !== ''} canSend={canSend} />
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
