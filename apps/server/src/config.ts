import { existsSync } from 'node:fs';
import path from 'node:path';

import { harnessIdSchema } from '@cortex/protocol';

import { githubLoginFolders, modelEnv, requireEnv, setEnv } from './config.utils.ts';
import type { HarnessConfig } from './harness/harness.config.ts';
import { resolveFolder } from './platform/lib/folder.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** What the server is set up with, read from the environment once, as `main.ts` starts. What the harnesses take of it is theirs to say. */
export interface Config extends HarnessConfig {
  readonly root: string;
  readonly port: number;
  /** The built client to serve; in development Vite serves it instead. */
  readonly webRoot: string | undefined;
  readonly databaseFile: string;
  /** The folder in which each thread works in one of its own. */
  readonly workspace: string;
  /** Where a repository on GitHub is cloned to when nobody says where. */
  readonly clones: string;
  /** Where the GitHub CLI keeps its login: a folder of its own, or on macOS the keychain. */
  readonly githubLogins: readonly string[];
  /** The folder of what is this user's and no repository's: the key that encrypts the access tokens. */
  readonly cortexHome: string;
}

export function readConfig(): Config {
  const codexBaseUrl = setEnv('CODEX_BASE_URL');
  const defaultHarness = setEnv('DEFAULT_HARNESS');
  // The built client is served in production only; in development Vite serves it.
  const isProduction = process.env.NODE_ENV === 'production';
  const builtClient = path.join(ROOT, 'apps/web/dist');
  if (isProduction && !existsSync(builtClient)) {
    throw new Error('The web client is not built: run pnpm build first');
  }
  return {
    root: ROOT,
    port: Number(requireEnv('PORT')),
    webRoot: isProduction ? builtClient : undefined,
    databaseFile: path.resolve(ROOT, requireEnv('DATABASE_URL')),
    harnessHome: {
      claude: resolveFolder(ROOT, setEnv('CLAUDE_CONFIG_DIR') ?? 'data/claude'),
      codex: resolveFolder(ROOT, setEnv('CODEX_HOME') ?? 'data/codex')
    },
    workspace: resolveFolder(ROOT, setEnv('WORKSPACE_DIR') ?? 'data/workspace'),
    clones: resolveFolder(ROOT, setEnv('REPOSITORIES_DIR') ?? 'data/repositories'),
    githubLogins: githubLoginFolders(),
    cortexHome: resolveFolder(ROOT, setEnv('CORTEX_HOME') ?? '~/.cortex'),
    claude: {
      apiKey: setEnv('ANTHROPIC_API_KEY'),
      authToken: setEnv('ANTHROPIC_AUTH_TOKEN'),
      baseUrl: setEnv('ANTHROPIC_BASE_URL'),
      defaultModel: modelEnv('CLAUDE_MODEL', 'claude')
    },
    codex: {
      apiKey: setEnv('CODEX_API_KEY') ?? setEnv('OPENAI_API_KEY'),
      gateway:
        codexBaseUrl === undefined
          ? undefined
          : { baseUrl: codexBaseUrl, name: setEnv('CODEX_GATEWAY_NAME') ?? 'OpenAI-compatible gateway' },
      defaultModel: modelEnv('CODEX_MODEL', 'codex')
    },
    defaultHarness: defaultHarness === undefined ? undefined : harnessIdSchema.parse(defaultHarness)
  };
}
