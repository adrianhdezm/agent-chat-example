import type { ReactNode } from 'react';

import { type Conversations, ConversationsContext } from '~/contexts/conversations-context';
import { type OpenConversation, OpenConversationContext } from '~/contexts/open-conversation-context';
import { emptyConversationList } from '~/lib/conversation-list';
import { noConversationView } from '~/lib/conversation-view';

const stubConversations: Conversations = {
  ...emptyConversationList,
  refresh: () => Promise.resolve(),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubOpenConversation: OpenConversation = {
  view: noConversationView,
  isConnected: true,
  open: () => undefined,
  send: () => undefined,
  stop: () => undefined
};

interface StubContextsProps {
  readonly conversations?: Partial<Conversations>;
  readonly open?: Partial<OpenConversation>;
  readonly children: ReactNode;
}

/** The contexts the components read, without a server: connected and empty, except for what the test passes. */
export function StubContexts({ conversations, open, children }: StubContextsProps) {
  return (
    <ConversationsContext value={{ ...stubConversations, ...conversations }}>
      <OpenConversationContext value={{ ...stubOpenConversation, ...open }}>{children}</OpenConversationContext>
    </ConversationsContext>
  );
}
