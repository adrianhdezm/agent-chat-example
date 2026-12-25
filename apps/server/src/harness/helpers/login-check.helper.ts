import type { LoginCheck } from '../harness.interface.ts';

/**
 * What the status of a list of models says of the key it was asked with; `null` is for an address that was not reached. A gateway need
 * not have such a list, and one that has none did not refuse the key. A 403 can be about the list alone, as for a key that may only
 * run models.
 */
export function loginCheckFrom(status: number | null): LoginCheck {
  if (status === 401) {
    return 'refused';
  }
  const isTaken = status !== null && ((status >= 200 && status < 300) || status === 404 || status === 405);
  return isTaken ? 'ready' : 'unverified';
}

/** An address below another, whether or not that one ends with a slash. */
export function addressBelow(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path}`;
}
