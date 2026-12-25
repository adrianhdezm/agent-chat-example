import { CREDENTIAL_VARIABLES } from '../../harness.constants.ts';

/** The variables Codex runs with: those of the server without its keys, as Codex is given its own as an option, and its home. */
export function codexEnvironment(home: string): Record<string, string> {
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  const kept = Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]));
  return { ...Object.fromEntries(kept), CODEX_HOME: home };
}
