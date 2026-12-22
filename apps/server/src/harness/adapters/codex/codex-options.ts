import type { QueryOptions } from '@cortex/codex-agent';

import { CREDENTIAL_VARIABLES, SANDBOX_VARIABLES } from '../../harness.constants.ts';
import type { AgentProfile } from '../../harness.interface.ts';
import { CONFIG, DEFAULT_MODEL, START_NEW_IF_RESUME_FAILS } from './codex.constants.ts';

/** What Codex logs in with and where, and the `codex` to run in place of the one `@openai/codex` installed, as tests do. */
export interface CodexHarnessOptions extends Pick<QueryOptions, 'apiKey' | 'gateway' | 'codexPath'> {
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
  /** The model of an agent that names none. */
  readonly defaultModel?: string | undefined;
}

/** The variables of the server without its keys: Codex is given its own as an option. */
function environmentWithoutKeys(): Record<string, string> {
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]))
  );
}

/** Where a session runs and what it can do: the same for a session that continues another. `home` is where Codex keeps everything. */
export function codexOptionsIn(
  cwd: string,
  { home, apiKey, gateway, codexPath, privatePaths = [], defaultModel = DEFAULT_MODEL }: CodexHarnessOptions & { readonly home: string },
  { model, instructions }: AgentProfile
): QueryOptions {
  return {
    cwd,
    model: model ?? defaultModel,
    developerInstructions: instructions,
    // Nobody can answer a question about a command, as with Claude's `dontAsk`.
    approvalPolicy: 'never',
    startNewIfResumeFails: START_NEW_IF_RESUME_FAILS,
    apiKey,
    gateway,
    permissions: { privatePaths },
    config: CONFIG,
    env: { ...environmentWithoutKeys(), ...SANDBOX_VARIABLES, CODEX_HOME: home },
    codexPath
  };
}
