import path from 'node:path';

import { type HarnessId, harnessIdSchema } from '@cortex/protocol';

import { logger } from '../platform/logger.ts';
import { ClaudeHarness } from './adapters/claude/claude-harness.ts';
import { CodexHarness } from './adapters/codex/codex-harness.ts';
import type { CodexHarnessOptions } from './adapters/codex/codex-options.ts';
import type { Harness } from './harness.interface.ts';

/** What the harnesses are set up with. */
export interface HarnessSettings {
  /** Where each harness keeps what is its own. */
  readonly harnessHome: Readonly<Record<HarnessId, string>>;
  readonly claude: { readonly hasCredentials: boolean; readonly defaultModel: string | undefined };
  readonly codex: Readonly<Record<'apiKey' | 'defaultModel', string | undefined>> & { readonly gateway: CodexHarnessOptions['gateway'] };
  /** The harness new threads run on, when one is set. */
  readonly defaultHarness: HarnessId | undefined;
  /** The files of the app that no agent may read. */
  readonly appFiles: readonly string[];
}

/**
 * What agents are kept from reading: the files of the app, and what the other harness keeps. Of its own folder Codex needs some to run
 * commands, so only the login and the transcripts in it are private.
 */
function privatePaths({ appFiles, harnessHome }: HarnessSettings): Record<HarnessId, string[]> {
  const { claude, codex } = harnessHome;
  return { claude: [...appFiles, codex], codex: [...appFiles, claude, path.join(codex, 'auth.json'), path.join(codex, 'sessions')] };
}

/** The harnesses this server can run, as it has their credentials, and the one whose built-in agent a new thread is with. */
export interface AvailableHarnesses {
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly defaultHarness: HarnessId;
}

/**
 * The harnesses with their credentials, and the default one, which must be one of them, or else the first. The SDKs read the
 * credentials themselves; checking here leaves out a harness that could only fail, and fails at start when none can run.
 */
export function harnessesFrom(settings: HarnessSettings): AvailableHarnesses {
  const { harnessHome, claude, codex } = settings;
  const kept = privatePaths(settings);
  const hasCredentials: Record<HarnessId, () => boolean> = {
    claude: () => claude.hasCredentials,
    // Or what `codex login` keeps there, for a ChatGPT plan.
    codex: () => CodexHarness.hasCredentials(harnessHome.codex, { apiKey: codex.apiKey, gateway: codex.gateway })
  };
  const start: Record<HarnessId, () => Harness> = {
    claude: () => new ClaudeHarness(harnessHome.claude, { privatePaths: kept.claude, defaultModel: claude.defaultModel }),
    codex: () =>
      new CodexHarness(harnessHome.codex, {
        privatePaths: kept.codex,
        defaultModel: codex.defaultModel,
        apiKey: codex.apiKey,
        gateway: codex.gateway
      })
  };
  if (codex.gateway !== undefined && codex.apiKey === undefined) {
    logger.warn('Codex is left out: CODEX_BASE_URL needs a key for the gateway, in OPENAI_API_KEY or CODEX_API_KEY');
  }
  const available = harnessIdSchema.options.filter((id) => hasCredentials[id]());
  const [first] = available;
  if (first === undefined) {
    throw new Error(
      'No credentials for an agent: set ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) for Claude, or OPENAI_API_KEY for Codex, in .env'
    );
  }
  const defaultHarness = settings.defaultHarness ?? first;
  if (!available.includes(defaultHarness)) {
    throw new Error(`DEFAULT_HARNESS is ${defaultHarness}, which has no credentials in .env`);
  }
  return { harnesses: new Map(available.map((id) => [id, start[id]()])), defaultHarness };
}
