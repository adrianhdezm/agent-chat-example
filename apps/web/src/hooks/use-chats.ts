import { useCallback, useState } from 'react';

import type { Chat } from '@agent-chat/shared';

import * as api from '~/lib/api';

export interface Chats {
  readonly chats: readonly Chat[];
  readonly error: string | null;
  readonly refresh: () => Promise<void>;
  /** The new chat, or undefined when it could not be created. */
  readonly create: () => Promise<Chat | undefined>;
  /** Whether the chat was deleted. */
  readonly remove: (chatId: string) => Promise<boolean>;
}

/** The chat list. A request that fails leaves the list as it was and sets `error`. */
export function useChats(): Chats {
  const [chats, setChats] = useState<readonly Chat[]>([]);
  const [error, setError] = useState<string | null>(null);

  const attempt = useCallback(async <T>(action: () => Promise<T>, failure: string): Promise<T | undefined> => {
    try {
      const result = await action();
      setError(null);
      return result;
    } catch (err) {
      console.error(failure, err);
      setError(failure);
      return undefined;
    }
  }, []);

  const refresh = useCallback(async () => {
    const latest = await attempt(api.fetchChats, 'Could not load the chats');
    if (latest) {
      setChats(latest);
    }
  }, [attempt]);

  const create = useCallback(async () => {
    const chat = await attempt(api.createChat, 'Could not create a chat');
    if (chat) {
      setChats((current) => [chat, ...current]);
    }
    return chat;
  }, [attempt]);

  const remove = useCallback(
    async (chatId: string) => {
      const isDeleted = await attempt(async () => {
        await api.deleteChat(chatId);
        return true;
      }, 'Could not delete the chat');
      if (isDeleted) {
        setChats((current) => current.filter(({ id }) => id !== chatId));
      }
      return isDeleted ?? false;
    },
    [attempt]
  );

  return { chats, error, refresh, create, remove };
}
