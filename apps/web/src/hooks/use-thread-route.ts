import { useSyncExternalStore } from 'react';

import { hashOfThread, threadIdOfHash } from '~/lib/thread-route';

export interface NavigateOptions {
  /** Takes the place of the current entry in the history instead of adding one, so Back does not return to it. */
  readonly replace?: boolean;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  window.addEventListener('popstate', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener('popstate', onChange);
  };
}

function readThreadId(): string | null {
  return threadIdOfHash(window.location.hash);
}

/** Puts the thread in the URL, or takes it out. */
function navigate(threadId: string | null, { replace = false }: NavigateOptions = {}): void {
  if (readThreadId() === threadId) {
    return;
  }
  const { pathname, search } = window.location;
  const url = threadId === null ? `${pathname}${search}` : hashOfThread(threadId);
  if (replace) {
    window.history.replaceState(window.history.state, '', url);
  } else {
    window.history.pushState(window.history.state, '', url);
  }
  // Neither fires an event of its own.
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

interface ThreadRoute {
  /** The thread the URL names: the one to open after a refresh, a link, or Back and Forward. */
  readonly routedThreadId: string | null;
  readonly navigate: typeof navigate;
}

/** The thread in the URL's hash. Only this hook reads or changes it. */
export function useThreadRoute(): ThreadRoute {
  const routedThreadId = useSyncExternalStore(subscribe, readThreadId);
  return { routedThreadId, navigate };
}
