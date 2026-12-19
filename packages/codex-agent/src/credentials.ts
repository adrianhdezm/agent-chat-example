import { existsSync } from 'node:fs';
import path from 'node:path';

import type { CodexGateway } from './gateway.ts';

/** What a query logs in with. */
export interface CodexCredentials {
  readonly apiKey?: string | undefined;
  readonly gateway?: CodexGateway | undefined;
}

/**
 * Whether Codex has what it needs to log in: a key, or what `codex login` kept in `home`, its `CODEX_HOME`. That login is for OpenAI
 * only: with a gateway, Codex would send its tokens there.
 */
export function hasCredentials(home: string, { apiKey, gateway }: CodexCredentials): boolean {
  return apiKey !== undefined || (gateway === undefined && existsSync(path.join(home, 'auth.json')));
}

/** Throws rather than have Codex send a saved login to a gateway. */
export function requireGatewayKey({ apiKey, gateway }: CodexCredentials): void {
  if (gateway !== undefined && apiKey === undefined) {
    throw new Error('A gateway needs an apiKey: without one, Codex would send it the login saved in CODEX_HOME');
  }
}
