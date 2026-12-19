import { tmpdir } from 'node:os';
import path from 'node:path';

import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';

/** What programs need in order to work in a sandbox: every agent's commands have these. */
export const SANDBOX_VARIABLES = {
  // The network goes through a proxy, which Node's own `fetch` passes by unless told.
  NODE_USE_ENV_PROXY: '1',
  // Its own is in the home folder, where commands cannot write.
  npm_config_cache: path.join(tmpdir(), 'cortex-npm-cache')
};

/** The variables of the server without its keys, for a program that is not to have them. */
export function environmentWithoutKeys(): Record<string, string> {
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]))
  );
}
