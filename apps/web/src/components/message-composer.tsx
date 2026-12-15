import { type SubmitEvent, useReducer } from 'react';

import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { useConversation } from '~/contexts/conversation-context';

type DraftAction = { readonly type: 'edited'; readonly text: string } | { readonly type: 'sent' };

function draftReducer(_draft: string, action: DraftAction): string {
  return action.type === 'edited' ? action.text : '';
}

/** The message box. The draft stays in here, so that typing does not render the conversation again. */
export function MessageComposer() {
  const { conversation, isConnected, send } = useConversation();
  const [draft, dispatch] = useReducer(draftReducer, '');
  const isDisabled = !isConnected || conversation.isLoading;
  const content = draft.trim();

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (!isDisabled && content !== '') {
      send(content);
      dispatch({ type: 'sent' });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 border-t p-4">
      <Input
        name="message"
        aria-label="Message"
        autoComplete="off"
        value={draft}
        onChange={(event) => {
          dispatch({ type: 'edited', text: event.target.value });
        }}
        placeholder={isConnected ? 'Type a message...' : 'Connecting...'}
        disabled={isDisabled}
        className="h-10 flex-1 px-4"
      />
      <Button type="submit" disabled={isDisabled || content === ''} className="h-10 px-4">
        Send
      </Button>
    </form>
  );
}
