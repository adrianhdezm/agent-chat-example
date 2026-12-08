import { describe, expect, it } from 'vitest';

import type { Conversation } from '@agent-chat/shared';

import { type ConversationListAction, type ConversationListState, conversationListReducer } from '~/lib/conversation-list';

const conversation = (id: string): Conversation => ({
  id,
  title: id,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
});
const failed: ConversationListState = { conversations: [conversation('a'), conversation('b')], error: 'Could not load the conversations' };

describe('conversation-list', () => {
  it.each<[string, ConversationListAction, string[]]>([
    ['replaces the conversations with those loaded', { type: 'loaded', conversations: [conversation('c')] }, ['c']],
    ['puts a new conversation first', { type: 'created', conversation: conversation('c') }, ['c', 'a', 'b']],
    ['drops a deleted conversation', { type: 'deleted', conversationId: 'a' }, ['b']]
  ])('%s, and clears the last error', (_case, action, ids) => {
    const state = conversationListReducer(failed, action);

    expect(state.conversations.map(({ id }) => id)).toEqual(ids);
    expect(state.error).toBeNull();
  });

  it('keeps the conversations when a request fails', () => {
    const state = conversationListReducer({ ...failed, error: null }, { type: 'failed', error: 'No' });

    expect(state).toEqual({ ...failed, error: 'No' });
  });
});
