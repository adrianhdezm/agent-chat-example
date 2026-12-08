import type { ReactNode } from 'react';

import { ConversationContext, type OpenConversation } from '~/contexts/conversation-context';
import { type Threads, ThreadsContext } from '~/contexts/threads-context';
import { noConversation } from '~/lib/conversation';
import { emptyThreadList } from '~/lib/thread-list';

const stubThreads: Threads = {
  ...emptyThreadList,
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
  readonly threads?: Partial<Threads>;
  readonly open?: Partial<OpenConversation>;
  readonly children: ReactNode;
}

/** The contexts the components read, without a server: connected and empty, except for what the test passes. */
export function StubContexts({ threads, open, children }: StubContextsProps) {
  return (
    <ThreadsContext value={{ ...stubThreads, ...threads }}>
      <ConversationContext value={{ ...stubConversation, ...open }}>{children}</ConversationContext>
    </ThreadsContext>
  );
}
