import type { ReactNode } from 'react';

import { type Chats, ChatsContext } from '~/contexts/chats-context';
import { ConversationContext, type OpenConversation } from '~/contexts/conversation-context';
import { emptyChatList } from '~/lib/chat-list';
import { noConversation } from '~/lib/conversation';

const stubChats: Chats = {
  ...emptyChatList,
  refresh: () => Promise.resolve(),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubConversation: OpenConversation = {
  conversation: noConversation,
  isConnected: true,
  open: () => undefined,
  send: () => undefined,
  stop: () => undefined
};

interface StubContextsProps {
  readonly chats?: Partial<Chats>;
  readonly open?: Partial<OpenConversation>;
  readonly children: ReactNode;
}

/** The contexts the components read, without a server: connected and empty, except for what the test passes. */
export function StubContexts({ chats, open, children }: StubContextsProps) {
  return (
    <ChatsContext value={{ ...stubChats, ...chats }}>
      <ConversationContext value={{ ...stubConversation, ...open }}>{children}</ConversationContext>
    </ChatsContext>
  );
}
