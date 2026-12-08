import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import { ConversationsContext } from '~/contexts/conversations-context';
import * as api from '~/lib/api';
import { conversationListReducer, emptyConversationList } from '~/lib/conversation-list';

/** Holds the conversation list and the requests that change it. */
export function ConversationsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(conversationListReducer, emptyConversationList);

  const fail = useCallback((error: string, cause: unknown) => {
    console.error(error, cause);
    dispatch({ type: 'failed', error });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const conversations = await api.fetchConversations();
      dispatch({ type: 'loaded', conversations });
    } catch (err) {
      fail('Could not load the conversations', err);
    }
  }, [fail]);

  const create = useCallback(async () => {
    try {
      const conversation = await api.createConversation();
      dispatch({ type: 'created', conversation });
      return conversation;
    } catch (err) {
      fail('Could not create a conversation', err);
      return undefined;
    }
  }, [fail]);

  const remove = useCallback(
    async (conversationId: string) => {
      try {
        await api.deleteConversation(conversationId);
        dispatch({ type: 'deleted', conversationId });
        return true;
      } catch (err) {
        fail('Could not delete the conversation', err);
        return false;
      }
    },
    [fail]
  );

  const value = useMemo(() => ({ ...state, refresh, create, remove }), [state, refresh, create, remove]);

  return <ConversationsContext value={value}>{children}</ConversationsContext>;
}
