import { ArrowUpIcon, SquareIcon } from 'lucide-react';
import { type KeyboardEvent, type SubmitEvent, useReducer } from 'react';

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '~/components/ui/input-group';
import { useConversation } from '~/contexts/conversation-context';
import { hasRunningTool } from '~/lib/conversation';

type DraftAction = { readonly type: 'edited'; readonly text: string } | { readonly type: 'sent' };

function draftReducer(_draft: string, action: DraftAction): string {
  return action.type === 'edited' ? action.text : '';
}

/**
 * The message box: Enter sends, Shift+Enter starts a new line. Typing the next message is always possible, and while the
 * agent replies Stop takes Send's place. The draft stays in here, so that typing does not render the conversation again.
 */
export function MessageComposer() {
  const { conversation, isConnected, send, stop } = useConversation();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const { isLoading, isRunning } = conversation;
  // A background command can outlive the agent's turn, and is there to stop too.
  const canStop = isConnected && (isRunning || hasRunningTool(conversation));
  const content = draft.trim();
  const isSendable = isConnected && !isLoading && !isRunning && content !== '';

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (isSendable) {
      send(content);
      dispatch({ type: 'sent' });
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
            dispatch({ type: 'edited', text: event.target.value });
          }}
          onKeyDown={handleKeyDown}
          placeholder={isConnected ? 'Type a message...' : 'Connecting...'}
          className="max-h-48 min-h-11 px-3 py-3"
        />
        <InputGroupAddon align="inline-end" className="self-end">
          {(isRunning || canStop) && (
            <InputGroupButton variant="outline" size="icon-sm" aria-label="Stop" disabled={!canStop} onClick={stop}>
              <SquareIcon className="fill-current" />
            </InputGroupButton>
          )}
          {!isRunning && (
            <InputGroupButton type="submit" variant="default" size="icon-sm" aria-label="Send" disabled={!isSendable}>
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
