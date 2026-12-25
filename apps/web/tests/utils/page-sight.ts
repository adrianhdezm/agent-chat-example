import { vi } from 'vitest';

/** Puts the page out of sight, as a tab behind another, or back. `vi.restoreAllMocks` gives the real one back. */
export function putInSight(isInSight: boolean): void {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(isInSight ? 'visible' : 'hidden');
  document.dispatchEvent(new Event('visibilitychange'));
}
