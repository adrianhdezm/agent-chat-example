import { HARNESS_NAME, type HarnessId, type HarnessStatus } from '@cortex/protocol';

/** How the login of a harness stands, in a few words. */
export const STATUS_LABEL: Record<HarnessStatus, string> = {
  checking: 'Checking…',
  ready: 'Connected',
  unverified: 'Not checked',
  refused: 'Login refused',
  not_set_up: 'Not set up'
};

/** What that means for who uses it. */
export function describeStatus(id: HarnessId, status: HarnessStatus): string {
  const name = HARNESS_NAME[id];
  switch (status) {
    case 'checking':
      return 'Trying its login.';
    case 'ready':
      return `The login works. Threads can run on ${name}.`;
    case 'unverified':
      return `There is a login, but it could not be checked. You can use ${name}; this tries again by itself.`;
    case 'refused':
      return `The login no longer works, or never did. Set up another to use ${name}.`;
    case 'not_set_up':
      return `Set up a login to use ${name}.`;
  }
}

/** The command that logs Codex in on a ChatGPT plan, for a shell in Cortex's own folder. The folder it names may have any name. */
export function codexLoginCommand(home: string): string {
  return `CODEX_HOME='${home.replaceAll("'", "'\\''")}' pnpm --filter @cortex/codex-agent exec codex login`;
}
