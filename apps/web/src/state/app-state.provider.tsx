import type { ReactNode } from 'react';

import { AgentListProvider } from '~/state/agent-list/agent-list.provider';
import { EnvironmentListProvider } from '~/state/environment-list/environment-list.provider';
import { OpenThreadProvider } from '~/state/open-thread/open-thread.provider';
import { ThreadListProvider } from '~/state/thread-list/thread-list.provider';

/**
 * All the app's state, a slice in a provider of its own, as a store would hold it. The open thread comes last: it reads the lists again
 * when the server says they changed. Each takes what is inside as `children`, so a change to one draws again only what reads it.
 */
export function AppStateProvider({ children }: { readonly children: ReactNode }) {
  return (
    <ThreadListProvider>
      <AgentListProvider>
        <EnvironmentListProvider>
          <OpenThreadProvider>{children}</OpenThreadProvider>
        </EnvironmentListProvider>
      </AgentListProvider>
    </ThreadListProvider>
  );
}
