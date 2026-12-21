import { existsSync } from 'node:fs';
import path from 'node:path';

import { type HarnessId, harnessIdSchema } from '@cortex/protocol';

import { resolveFolder } from './helpers/folder.helper.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** A setting from `.env`; an empty value, as `.env.example` leaves the keys, is none. */
function setEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

function requireEnv(name: string): string {
  const value = setEnv(name);
  if (value === undefined) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}

function findWebRoot(): string | undefined {
  if (process.env.NODE_ENV !== 'production') {
    return undefined;
  }
  const webRoot = path.join(ROOT, 'apps/web/dist');
  if (!existsSync(webRoot)) {
    throw new Error('The web client is not built: run pnpm build first');
  }
  return webRoot;
}

/** Where Codex logs in, when not at OpenAI. */
export interface CodexGatewaySetting {
  readonly baseUrl: string;
  readonly name: string;
}

/** What the server is set up with, read from the environment once, as `server.ts` starts. */
export interface Config {
  readonly root: string;
  readonly port: number;
  /** The built client to serve; in development Vite serves it instead. */
  readonly webRoot: string | undefined;
  readonly databaseFile: string;
  /**
   * Where each harness keeps its settings, its transcripts and, for Codex, its login. Folders of the app's own unless `.env` names
   * others, so that the Claude Code and the Codex set up on the machine stay out of the threads.
   */
  readonly harnessHome: Readonly<Record<HarnessId, string>>;
  /** The folder in which each thread works in one of its own. */
  readonly workspace: string;
  readonly claude: { readonly hasCredentials: boolean; readonly defaultModel: string | undefined };
  readonly codex: {
    /** The key Codex logs in with: its app server reads none from its environment. */
    readonly apiKey: string | undefined;
    readonly gateway: CodexGatewaySetting | undefined;
    readonly defaultModel: string | undefined;
  };
  /** The harness new threads run on, when `.env` names one. */
  readonly defaultHarness: HarnessId | undefined;
}

export function readConfig(): Config {
  const codexBaseUrl = setEnv('CODEX_BASE_URL');
  const defaultHarness = setEnv('DEFAULT_HARNESS');
  return {
    root: ROOT,
    port: Number(requireEnv('PORT')),
    webRoot: findWebRoot(),
    databaseFile: path.resolve(ROOT, requireEnv('DATABASE_URL')),
    harnessHome: {
      claude: resolveFolder(ROOT, setEnv('CLAUDE_CONFIG_DIR') ?? 'data/claude'),
      codex: resolveFolder(ROOT, setEnv('CODEX_HOME') ?? 'data/codex')
    },
    workspace: resolveFolder(ROOT, setEnv('WORKSPACE_DIR') ?? 'data/workspace'),
    claude: {
      hasCredentials: (setEnv('ANTHROPIC_API_KEY') ?? setEnv('ANTHROPIC_AUTH_TOKEN')) !== undefined,
      defaultModel: setEnv('CLAUDE_MODEL')
    },
    codex: {
      apiKey: setEnv('CODEX_API_KEY') ?? setEnv('OPENAI_API_KEY'),
      gateway:
        codexBaseUrl === undefined
          ? undefined
          : { baseUrl: codexBaseUrl, name: setEnv('CODEX_GATEWAY_NAME') ?? 'OpenAI-compatible gateway' },
      defaultModel: setEnv('CODEX_MODEL')
    },
    defaultHarness: defaultHarness === undefined ? undefined : harnessIdSchema.parse(defaultHarness)
  };
}
