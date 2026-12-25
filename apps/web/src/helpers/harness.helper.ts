import { HARNESS_NAME, type HarnessId, type HarnessStatus } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** What the login of a harness as it stands means for who uses it. */
export function describeStatus(id: HarnessId, status: HarnessStatus): string {
  return t(`harness.about.${status}`, { name: HARNESS_NAME[id] });
}

/** The command that logs Codex in on a ChatGPT plan, for a shell in Cortex's own folder. The folder it names may have any name. */
export function codexLoginCommand(home: string): string {
  return `CODEX_HOME='${home.replaceAll("'", "'\\''")}' pnpm --filter @cortex/codex-agent exec codex login`;
}
