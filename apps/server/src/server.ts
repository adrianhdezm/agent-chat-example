import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { type HarnessId, harnessIdSchema } from '@cortex/protocol';

import { createApp } from './app.ts';
import { AgentDao } from './daos/agent.dao.ts';
import { EnvironmentDao } from './daos/environment.dao.ts';
import { ThreadMessageDao } from './daos/thread-message.dao.ts';
import { ThreadSessionDao } from './daos/thread-session.dao.ts';
import { ThreadToolCallDao } from './daos/thread-tool-call.dao.ts';
import { ThreadTurnDao } from './daos/thread-turn.dao.ts';
import { ThreadDao } from './daos/thread.dao.ts';
import { WorkingCopyDao } from './daos/working-copy.dao.ts';
import { applyMigrations, createDbClient } from './db/client.ts';
import { closeServer } from './helpers/close-server.helper.ts';
import { resolveFolder } from './helpers/folder.helper.ts';
import { logger } from './logger.ts';
import type { AgentHarness, HarnessChoice } from './models/agent.model.ts';
import { AgentRegistry } from './real-time/agent-registry.ts';
import { EnvironmentRegistry } from './real-time/environment-registry.ts';
import { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import { WorkingCopyRegistry } from './real-time/working-copy-registry.ts';
import { createClaudeHarness } from './services/claude-agent.service.ts';
import { createCodexHarness, hasCodexCredentials } from './services/codex-agent.service.ts';
import { createGitHub } from './services/github.service.ts';
import { createRepositories } from './services/repositories.service.ts';
import { createScriptRunner } from './services/script-runner.service.ts';
import { createWorkspace } from './services/workspace.service.ts';
import { createSocketServer } from './socket-server.ts';

const HOST = '127.0.0.1';
const ROOT = path.resolve(import.meta.dirname, '../../..');

/** A setting from `.env`; an empty value, as `.env.example` leaves the keys, is none. */
function setEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

/**
 * Where each harness keeps its settings, its transcripts and, for Codex, its login. Folders of the app's own unless `.env` names
 * others, so that the Claude Code and the Codex set up on the machine stay out of the threads.
 */
const HARNESS_HOME: Record<HarnessId, string> = {
  claude: resolveFolder(ROOT, setEnv('CLAUDE_CONFIG_DIR') ?? 'data/claude'),
  codex: resolveFolder(ROOT, setEnv('CODEX_HOME') ?? 'data/codex')
};

/** The folder of the environments, in which each thread works in its own environment's. */
const WORKSPACE = resolveFolder(ROOT, setEnv('WORKSPACE_DIR') ?? 'data/workspace');

/**
 * What agents are kept from reading: the keys in `.env`, the threads, and what the other harness keeps. Of its own folder Codex needs
 * some to run commands, so only the login and the transcripts in it are private.
 */
function privatePaths(database: string): Record<HarnessId, string[]> {
  const shared = [path.join(ROOT, '.env'), database, `${database}-wal`, `${database}-shm`];
  const { claude, codex } = HARNESS_HOME;
  return { claude: [...shared, codex], codex: [...shared, claude, path.join(codex, 'auth.json'), path.join(codex, 'sessions')] };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}

/** The key Codex logs in with, and the address of its gateway. */
const CODEX_KEY = setEnv('CODEX_API_KEY') ?? setEnv('OPENAI_API_KEY');
const CODEX_BASE_URL = setEnv('CODEX_BASE_URL');

/**
 * Whether each harness has its credentials. The SDKs read them themselves; checking here leaves out a harness that could only fail,
 * and fails at start when none can run.
 */
const HAS_CREDENTIALS: Record<HarnessId, () => boolean> = {
  claude: () => (setEnv('ANTHROPIC_API_KEY') ?? setEnv('ANTHROPIC_AUTH_TOKEN')) !== undefined,
  // Or what `codex login` keeps there, for a ChatGPT plan.
  codex: () =>
    hasCodexCredentials({ apiKey: CODEX_KEY, baseUrl: CODEX_BASE_URL, hasLogin: existsSync(path.join(HARNESS_HOME.codex, 'auth.json')) })
};

/** The harnesses with their credentials, and `DEFAULT_HARNESS`, which must be one of them, or else the first. */
function chooseHarnesses(database: string): HarnessChoice {
  const codexGatewayName = setEnv('CODEX_GATEWAY_NAME') ?? 'OpenAI-compatible gateway';
  const kept = privatePaths(database);
  const start: Record<HarnessId, () => AgentHarness> = {
    claude: () => createClaudeHarness(HARNESS_HOME.claude, { privatePaths: kept.claude, defaultModel: setEnv('CLAUDE_MODEL') }),
    codex: () =>
      createCodexHarness(HARNESS_HOME.codex, {
        privatePaths: kept.codex,
        defaultModel: setEnv('CODEX_MODEL'),
        // Codex's app server reads no key from its environment: it is given this one to log in with.
        ...(CODEX_KEY === undefined ? {} : { apiKey: CODEX_KEY }),
        ...(CODEX_BASE_URL === undefined ? {} : { gateway: { baseUrl: CODEX_BASE_URL, name: codexGatewayName } })
      })
  };
  if (CODEX_BASE_URL !== undefined && CODEX_KEY === undefined) {
    logger.warn('Codex is left out: CODEX_BASE_URL needs a key for the gateway, in OPENAI_API_KEY or CODEX_API_KEY');
  }
  const available = harnessIdSchema.options.filter((id) => HAS_CREDENTIALS[id]());
  const [first] = available;
  if (first === undefined) {
    throw new Error(
      'No credentials for an agent: set ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) for Claude, or OPENAI_API_KEY for Codex, in .env'
    );
  }
  const asked = setEnv('DEFAULT_HARNESS');
  const defaultHarness = asked === undefined ? first : harnessIdSchema.parse(asked);
  if (!available.includes(defaultHarness)) {
    throw new Error(`DEFAULT_HARNESS is ${defaultHarness}, which has no credentials in .env`);
  }
  return { harnesses: new Map(available.map((id) => [id, start[id]()])), defaultHarness };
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

const port = Number(requireEnv('PORT'));
const webRoot = findWebRoot();
const databaseFile = path.resolve(ROOT, requireEnv('DATABASE_URL'));

mkdirSync(HARNESS_HOME.claude, { recursive: true });
mkdirSync(HARNESS_HOME.codex, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

const daos = {
  agentDao: new AgentDao(db),
  environmentDao: new EnvironmentDao(db),
  threadDao: new ThreadDao(db),
  threadMessageDao: new ThreadMessageDao(db),
  threadTurnDao: new ThreadTurnDao(db),
  threadToolCallDao: new ThreadToolCallDao(db),
  threadSessionDao: new ThreadSessionDao(db),
  workingCopyDao: new WorkingCopyDao(db)
};
const harnessChoice = chooseHarnesses(databaseFile);
logger.info(`Harnesses: ${[...harnessChoice.harnesses.keys()].join(', ')}; new threads run on ${harnessChoice.defaultHarness}`);
logger.info(`Environments are in ${WORKSPACE}`);
logger.info(`Claude keeps its files in ${HARNESS_HOME.claude}, Codex in ${HARNESS_HOME.codex}`);
// Where the server runs git, beside the threads and away from the agents.
const gitFolder = path.join(path.dirname(databaseFile), 'git');
const workspace = createWorkspace(WORKSPACE, gitFolder);
const gitHub = createGitHub();
const workingCopyRegistry = new WorkingCopyRegistry(daos, {
  workspace,
  repositories: createRepositories(gitFolder),
  scriptRunner: createScriptRunner()
});
const liveThreadRegistry = new LiveThreadRegistry(daos, harnessChoice, { workspace, workingCopyRegistry });
liveThreadRegistry.endInterruptedTurns();
const agentRegistry = new AgentRegistry(daos.agentDao, liveThreadRegistry);
const environmentRegistry = new EnvironmentRegistry(daos.environmentDao, { workspace, gitHub, workingCopyRegistry, liveThreadRegistry });
environmentRegistry.endInterruptedSetups();
const registries = { agentRegistry, environmentRegistry, liveThreadRegistry, workingCopyRegistry, gitHub };
const server = createServer(createApp({ db, ...daos, ...registries }, webRoot));
const socketServer = createSocketServer(server, registries);

server.listen(port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(port)}`);
});

async function shutDown(): Promise<void> {
  environmentRegistry.closeAll();
  liveThreadRegistry.closeAll();
  for (const client of socketServer.clients) {
    client.terminate();
  }
  socketServer.close();
  await closeServer(server);
  sqlite.close();
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
