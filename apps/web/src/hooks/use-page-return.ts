import { useEffect, useEffectEvent } from 'react';

/** Calls `onReturn` each time the reader comes back to the page, as from another tab. */
export function usePageReturn(onReturn: () => void): void {
  const handleVisibilityChange = useEffectEvent((): void => {
    if (document.visibilityState === 'visible') {
      onReturn();
    }
  });

  useEffect(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);
}
