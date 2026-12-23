import path from 'node:path';

import { type HarnessId, type ModelId, harnessIdSchema } from '@cortex/protocol';

import { logger } from '../../platform/logger.ts';
import type { HarnessConfig } from '../harness.config.ts';
import type { Harness } from '../harness.interface.ts';
import { ClaudeHarness } from './claude/claude-harness.ts';
import { DEFAULT_MODEL as CLAUDE_DEFAULT_MODEL } from './claude/claude.constants.ts';
import { CodexHarness } from './codex/codex-harness.ts';
import { DEFAULT_MODEL as CODEX_DEFAULT_MODEL } from './codex/codex.constants.ts';

/** What the harnesses are built from: their config, and what `main.ts` knows besides. */
export interface HarnessSettings extends HarnessConfig {
  /** The files of the app that no agent may read. */
  readonly appFiles: readonly string[];
}

/** The harnesses this server can run, as it has their credentials, and the one whose built-in agent a new thread is with. */
export interface AvailableHarnesses {
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly defaultHarness: HarnessId;
  /** The model of an agent that names none, for every harness: one without credentials has agents to show too. */
  readonly defaultModels: Readonly<Record<HarnessId, ModelId>>;
}

/**
 * The harnesses with their credentials, and the default one, which must be one of them, or else the first. The SDKs read the
 * credentials themselves; checking here leaves out a harness that could only fail, and fails at start when none can run.
 */
export function harnessesFrom(settings: HarnessSettings): AvailableHarnesses {
  const { appFiles, harnessHome, claude, codex } = settings;
  // What agents are kept from reading: the files of the app, and what the other harness keeps. Of its own folder Codex needs some
  // to run commands, so only the login and the transcripts in it are private.
  const kept: Record<HarnessId, string[]> = {
    claude: [...appFiles, harnessHome.codex],
    codex: [...appFiles, harnessHome.claude, path.join(harnessHome.codex, 'auth.json'), path.join(harnessHome.codex, 'sessions')]
  };
  const defaultModels = {
    claude: claude.defaultModel ?? CLAUDE_DEFAULT_MODEL,
    codex: codex.defaultModel ?? CODEX_DEFAULT_MODEL
  };
  const hasCredentials: Record<HarnessId, () => boolean> = {
    claude: () => claude.hasCredentials,
    // Or what `codex login` keeps there, for a ChatGPT plan.
    codex: () => CodexHarness.hasCredentials(harnessHome.codex, { apiKey: codex.apiKey, gateway: codex.gateway })
  };
  const start: Record<HarnessId, () => Harness> = {
    claude: () => new ClaudeHarness(harnessHome.claude, { privatePaths: kept.claude, defaultModel: defaultModels.claude }),
    codex: () =>
      new CodexHarness(harnessHome.codex, {
        privatePaths: kept.codex,
        defaultModel: defaultModels.codex,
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
  return { harnesses: new Map(available.map((id) => [id, start[id]()])), defaultHarness, defaultModels };
}
