import { tmpdir } from 'node:os';
import path from 'node:path';

/** The variables the harnesses' logins are in. The server has them, and the commands an agent runs must not. */
export const CREDENTIAL_VARIABLES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'] as const;

/** What programs need in order to work in a sandbox: every agent's commands have these. */
export const SANDBOX_VARIABLES = {
  // Its own is in the home folder, where commands cannot write.
  npm_config_cache: path.join(tmpdir(), 'cortex-npm-cache')
};
