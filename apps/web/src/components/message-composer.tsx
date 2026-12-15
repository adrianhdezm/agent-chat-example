import { ArrowUpIcon } from 'lucide-react';
import { type KeyboardEvent, type SubmitEvent, useEffect, useReducer, useRef } from 'react';

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '~/components/ui/input-group';
import { useOpenThread } from '~/contexts/open-thread-context';

type DraftAction = { readonly type: 'edited'; readonly text: string } | { readonly type: 'sent' };

function draftReducer(_draft: string, action: DraftAction): string {
  return action.type === 'edited' ? action.text : '';
}

/** Enter sends; with Shift it starts a new line, and while an input method is composing it picks a word. */
function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

/**
 * The message box. The next message can be written while the agent works, and sent once it is done. The draft stays in
 * here, so that typing does not render the messages again.
 */
export function MessageComposer() {
  const { status, isConnected, send } = useOpenThread();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const content = draft.trim();
  const canSend = isConnected && status === 'idle' && content !== '';

  // Ready to type in once the thread is open. On a touch screen this would bring up the keyboard, over the messages.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) {
      inputRef.current?.focus();
    }
  }, []);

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
          {/* Focusable, as the group dims as a whole when anything in it has the `disabled` attribute. */}
          <InputGroupButton
            type="submit"
            size="icon-sm"
            variant="default"
            aria-label="Send"
            disabled={!canSend}
            focusableWhenDisabled
            className="ml-auto rounded-full aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
