import type { ReactNode } from 'react';

import { OpenThreadContext, type OpenThreadContextValue } from '~/contexts/open-thread-context';
import { ThreadListContext, type ThreadListContextValue } from '~/contexts/thread-list-context';
import { noOpenThread } from '~/lib/open-thread';
import { emptyThreadList } from '~/lib/thread-list';

const stubThreadList: ThreadListContextValue = {
  ...emptyThreadList,
  status: 'ready',
  refresh: () => Promise.resolve(),
  loadHarnesses: () => Promise.resolve(),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubOpenThread: OpenThreadContextValue = {
  ...noOpenThread,
  isConnected: true,
  open: () => undefined,
  close: () => undefined,
  send: () => undefined,
  stop: () => undefined,
  chooseHarness: () => undefined
};

interface StubContextsProps {
  readonly threads?: Partial<ThreadListContextValue>;
  readonly open?: Partial<OpenThreadContextValue>;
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
