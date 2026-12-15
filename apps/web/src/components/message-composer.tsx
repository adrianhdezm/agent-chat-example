import { ArrowUpIcon } from 'lucide-react';
import { type KeyboardEvent, type SubmitEvent, useReducer } from 'react';

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '~/components/ui/input-group';
import { useConversation } from '~/contexts/conversation-context';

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
 * The message box. The next message can be written while the agent thinks, and sent once it has answered. The draft stays in
 * here, so that typing does not render the conversation again.
 */
export function MessageComposer() {
  const { conversation, isConnected, send } = useConversation();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const content = draft.trim();
  const canSend = isConnected && !conversation.isLoading && content !== '';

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
          className="max-h-60 min-h-12 px-3.5 pt-3"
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
            className="ml-auto rounded-full aria-disabled:opacity-50"
          >
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
