import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import { ChatsContext } from '~/contexts/chats-context';
import * as api from '~/lib/api';
import { chatListReducer, emptyChatList } from '~/lib/chat-list';

/** Holds the chat list and the requests that change it. */
export function ChatsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(chatListReducer, emptyChatList);

  const fail = useCallback((error: string, cause: unknown) => {
    console.error(error, cause);
    dispatch({ type: 'failed', error });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const chats = await api.fetchChats();
      dispatch({ type: 'loaded', chats });
    } catch (err) {
      fail('Could not load the chats', err);
    }
  }, [fail]);

  const create = useCallback(async () => {
    try {
      const chat = await api.createChat();
      dispatch({ type: 'created', chat });
      return chat;
    } catch (err) {
      fail('Could not create a chat', err);
      return undefined;
    }
  }, [fail]);

  const remove = useCallback(
    async (chatId: string) => {
      try {
        await api.deleteChat(chatId);
        dispatch({ type: 'deleted', chatId });
        return true;
      } catch (err) {
        fail('Could not delete the chat', err);
        return false;
      }
    },
    [fail]
  );

  const value = useMemo(() => ({ ...state, refresh, create, remove }), [state, refresh, create, remove]);

  return <ChatsContext value={value}>{children}</ChatsContext>;
}
