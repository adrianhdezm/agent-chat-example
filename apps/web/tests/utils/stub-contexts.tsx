import type { ReactNode } from 'react';

import { type OpenThread, OpenThreadContext } from '~/contexts/open-thread-context';
import { ThreadListContext, type ThreadListContextValue } from '~/contexts/thread-list-context';
import { noConversation } from '~/lib/conversation';
import { emptyThreadList } from '~/lib/thread-list';

const stubThreadList: ThreadListContextValue = {
  ...emptyThreadList,
  refresh: () => Promise.resolve(),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubOpenThread: OpenThread = {
  conversation: noConversation,
  isConnected: true,
  open: () => undefined,
  send: () => undefined
};

interface StubContextsProps {
  readonly threads?: Partial<ThreadListContextValue>;
  readonly open?: Partial<OpenThread>;
  readonly children: ReactNode;
}

/** The contexts the components read, without a server: connected and empty, except for what the test passes. */
export function StubContexts({ threads, open, children }: StubContextsProps) {
  return (
    <ThreadListContext value={{ ...stubThreadList, ...threads }}>
      <OpenThreadContext value={{ ...stubOpenThread, ...open }}>{children}</OpenThreadContext>
    </ThreadListContext>
  );
}
