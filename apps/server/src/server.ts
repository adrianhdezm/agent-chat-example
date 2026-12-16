import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { z } from 'zod';

import { type HarnessId, harnessIdSchema } from '@agent-chat/protocol';

import { createApp } from './app.ts';
import { ThreadMessageDao } from './daos/thread-message.dao.ts';
import { ThreadSessionDao } from './daos/thread-session.dao.ts';
import { ThreadTurnDao } from './daos/thread-turn.dao.ts';
import { ThreadDao } from './daos/thread.dao.ts';
import { applyMigrations, createDbClient } from './db/client.ts';
import { logger } from './logger.ts';
import type { AgentHarness, HarnessChoice } from './models/agent.model.ts';
import { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import { createClaudeHarness } from './services/claude-agent.service.ts';
import { createCodexHarness } from './services/codex-agent.service.ts';
import { createCodexStreamingHarness } from './services/codex-streaming-agent.service.ts';
import { createSocketServer } from './socket-server.ts';

const HOST = '127.0.0.1';
const ROOT = path.resolve(import.meta.dirname, '../../..');
/** Codex's own folder for this app, in place of `~/.codex`: its login and its transcripts. */
const CODEX_HOME = path.join(ROOT, 'data/codex');

/** A setting from `.env`; an empty value, as `.env.example` leaves the keys, is none. */
function setEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}

/**
 * Whether each harness has its credentials. The SDKs read them themselves; checking here leaves out a harness that could only fail,
 * and fails at start when none can run.
 */
const HAS_CREDENTIALS: Record<HarnessId, () => boolean> = {
  claude: () => (setEnv('ANTHROPIC_API_KEY') ?? setEnv('ANTHROPIC_AUTH_TOKEN')) !== undefined,
  // Or what `codex login` keeps there, for a ChatGPT plan.
  codex: () => (setEnv('CODEX_API_KEY') ?? setEnv('OPENAI_API_KEY')) !== undefined || existsSync(path.join(CODEX_HOME, 'auth.json'))
};

/** The harnesses with their credentials, and `DEFAULT_HARNESS`, which must be one of them, or else the first. */
function chooseHarnesses(cwd: string): HarnessChoice {
  // `codex exec` reads no OPENAI_API_KEY, so it is passed on as its own.
  const codexKey = setEnv('CODEX_API_KEY') ?? setEnv('OPENAI_API_KEY');
  // A prototype, to be chosen until it proves itself.
  const runtime = z.enum(['sdk', 'app-server']).parse(setEnv('CODEX_RUNTIME') ?? 'sdk');
  const createCodex = runtime === 'sdk' ? createCodexHarness : createCodexStreamingHarness;
  const start: Record<HarnessId, () => AgentHarness> = {
    claude: () => createClaudeHarness(cwd),
    codex: () => createCodex(cwd, CODEX_HOME, codexKey === undefined ? {} : { apiKey: codexKey })
  };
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

const workspace = path.join(ROOT, 'workspace');
mkdirSync(workspace, { recursive: true });
mkdirSync(CODEX_HOME, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

const daos = {
  threadDao: new ThreadDao(db),
  threadMessageDao: new ThreadMessageDao(db),
  threadTurnDao: new ThreadTurnDao(db),
  threadSessionDao: new ThreadSessionDao(db)
};
const harnessChoice = chooseHarnesses(workspace);
logger.info(`Agents: ${[...harnessChoice.harnesses.keys()].join(', ')}; new threads run on ${harnessChoice.defaultHarness}`);
const liveThreadRegistry = new LiveThreadRegistry(daos, harnessChoice);
liveThreadRegistry.endInterruptedTurns();
const server = createServer(createApp({ db, ...daos, liveThreadRegistry }, webRoot));
const socketServer = createSocketServer(server, liveThreadRegistry);

server.listen(port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(port)}`);
});

function shutDown(): void {
  liveThreadRegistry.closeAll();
  for (const client of socketServer.clients) {
    client.terminate();
  }
  socketServer.close();
  server.close(() => {
    sqlite.close();
  });
}

process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
