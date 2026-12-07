import { describe, expect, it } from 'vitest';

import type { Chat } from '@agent-chat/shared';

import { type ChatListAction, type ChatListState, chatListReducer } from '~/lib/chat-list';

const chat = (id: string): Chat => ({ id, title: id, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const failed: ChatListState = { chats: [chat('a'), chat('b')], error: 'Could not load the chats' };

describe('chat-list', () => {
  it.each<[string, ChatListAction, string[]]>([
    ['replaces the chats with those loaded', { type: 'loaded', chats: [chat('c')] }, ['c']],
    ['puts a new chat first', { type: 'created', chat: chat('c') }, ['c', 'a', 'b']],
    ['drops a deleted chat', { type: 'deleted', chatId: 'a' }, ['b']]
  ])('%s, and clears the last error', (_case, action, ids) => {
    const state = chatListReducer(failed, action);

    expect(state.chats.map(({ id }) => id)).toEqual(ids);
    expect(state.error).toBeNull();
  });

  it('keeps the chats when a request fails', () => {
    const state = chatListReducer({ ...failed, error: null }, { type: 'failed', error: 'No' });

    expect(state).toEqual({ ...failed, error: 'No' });
  });
});
