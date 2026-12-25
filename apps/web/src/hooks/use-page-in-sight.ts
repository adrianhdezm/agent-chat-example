import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => {
    document.removeEventListener('visibilitychange', onChange);
  };
}

/** Whether the page can be seen, as far as the browser knows: not in a tab behind another, nor in a window that is minimised or covered. */
export function usePageInSight(): boolean {
  return useSyncExternalStore(subscribe, () => document.visibilityState === 'visible');
}
