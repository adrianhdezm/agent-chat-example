import type { CodexConfigObject, QueryOptions, ResumeFailure } from '@cortex/codex-agent';

import { CREDENTIAL_VARIABLES, SANDBOX_VARIABLES } from '../../command-environment.ts';
import type { AgentProfile } from '../../harness.interface.ts';

/** For an agent that names none, when `.env` does not either. */
const MODEL = 'gpt-6.1-sol';

/**
 * Why a thread cannot be resumed and goes on in a new one: Codex no longer has it, it is from before the gateway was set or after it
 * was removed, or its gateway is set no longer. Anything else ends the session.
 */
const START_NEW_IF_RESUME_FAILS: readonly ResumeFailure[] = ['threadNotFound', 'providerChanged', 'providerGone'];

/** Settings the app gives every thread, on top of those of its sandbox. */
const CONFIG: CodexConfigObject = {
  // Through Codex itself, not its sandbox.
  web_search: 'live',
  // Codex has its own key in its environment when it is given one there, which its commands would get too.
  shell_environment_policy: { exclude: [...CREDENTIAL_VARIABLES] },
  // What its home does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
  features: { apps: false, plugins: false },
  skills: { include_instructions: false }
};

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
  { home, apiKey, gateway, codexPath, privatePaths = [], defaultModel = MODEL }: CodexHarnessOptions & { readonly home: string },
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
