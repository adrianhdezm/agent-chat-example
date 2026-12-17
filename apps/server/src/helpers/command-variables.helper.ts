import { tmpdir } from 'node:os';
import path from 'node:path';

/** What programs need in order to work in a sandbox: every agent's commands have these. */
export const SANDBOX_VARIABLES = {
  // The network goes through a proxy, which Node's own `fetch` passes by unless told.
  NODE_USE_ENV_PROXY: '1',
  // Its own is in the home folder, where commands cannot write.
  npm_config_cache: path.join(tmpdir(), 'cortex-npm-cache')
};
