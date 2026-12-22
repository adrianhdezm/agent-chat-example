import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { createActor, toPromise } from 'xstate';

import { type HarnessId, type ServerEvent, harnessIdSchema } from '@cortex/protocol';

import { createHarnessMachine, sessionFor } from './actors/harness.actor.ts';
import { createRegistryMachine } from './actors/thread-registry.actor.ts';
import { createThreadMachine } from './actors/thread.actor.ts';
import { createApp } from './app.ts';
import { type Config, readConfig } from './config.ts';
import { AgentDao } from './daos/agent.dao.ts';
import { ThreadMessageDao } from './daos/thread-message.dao.ts';
import { ThreadSessionDao } from './daos/thread-session.dao.ts';
import { ThreadToolCallDao } from './daos/thread-tool-call.dao.ts';
import { ThreadTurnDao } from './daos/thread-turn.dao.ts';
import { ThreadDao } from './daos/thread.dao.ts';
import { applyMigrations, createDbClient } from './db/client.ts';
import { closeServer } from './helpers/close-server.helper.ts';
import { Connections } from './helpers/connections.helper.ts';
import { PendingWork } from './helpers/pending-work.helper.ts';
import { logger } from './logger.ts';
import type { Harness, HarnessChoice } from './models/harness.model.ts';
import { AgentService } from './services/agent.service.ts';
import { ClaudeHarnessService } from './services/claude-harness.service.ts';
import { CodexHarnessService } from './services/codex-harness.service.ts';
import { LiveThreadService } from './services/live-thread.service.ts';
import { ThreadService } from './services/thread.service.ts';
import { WorkspaceService } from './services/workspace.service.ts';
import { createSocketServer } from './socket-server.ts';

const HOST = '127.0.0.1';

/**
 * What agents are kept from reading: the keys in `.env`, the threads, and what the other harness keeps. Of its own folder Codex needs
 * some to run commands, so only the login and the transcripts in it are private.
 */
function privatePaths({ root, databaseFile: database, harnessHome }: Config): Record<HarnessId, string[]> {
  const shared = [path.join(root, '.env'), database, `${database}-wal`, `${database}-shm`];
  const { claude, codex } = harnessHome;
  return { claude: [...shared, codex], codex: [...shared, claude, path.join(codex, 'auth.json'), path.join(codex, 'sessions')] };
}

/**
 * The harnesses with their credentials, and the default one, which must be one of them, or else the first. The SDKs read the
 * credentials themselves; checking here leaves out a harness that could only fail, and fails at start when none can run.
 */
function chooseHarnesses(config: Config): HarnessChoice {
  const { harnessHome, claude, codex } = config;
  const kept = privatePaths(config);
  const hasCredentials: Record<HarnessId, () => boolean> = {
    claude: () => claude.hasCredentials,
    // Or what `codex login` keeps there, for a ChatGPT plan.
    codex: () => CodexHarnessService.hasCredentials(harnessHome.codex, { apiKey: codex.apiKey, gateway: codex.gateway })
  };
  const start: Record<HarnessId, () => Harness> = {
    claude: () => new ClaudeHarnessService(harnessHome.claude, { privatePaths: kept.claude, defaultModel: claude.defaultModel }),
    codex: () =>
      new CodexHarnessService(harnessHome.codex, {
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
  const defaultHarness = config.defaultHarness ?? first;
  if (!available.includes(defaultHarness)) {
    throw new Error(`DEFAULT_HARNESS is ${defaultHarness}, which has no credentials in .env`);
  }
  return { harnesses: new Map(available.map((id) => [id, start[id]()])), defaultHarness };
}

const config = readConfig();

mkdirSync(config.harnessHome.claude, { recursive: true });
mkdirSync(config.harnessHome.codex, { recursive: true });

mkdirSync(path.dirname(config.databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(config.databaseFile);
applyMigrations(db);

const daos = {
  agentDao: new AgentDao(db),
  threadDao: new ThreadDao(db),
  threadMessageDao: new ThreadMessageDao(db),
  threadTurnDao: new ThreadTurnDao(db),
  threadToolCallDao: new ThreadToolCallDao(db),
  threadSessionDao: new ThreadSessionDao(db)
};
const harnesses = chooseHarnesses(config);
logger.info(`Harnesses: ${[...harnesses.harnesses.keys()].join(', ')}; new threads run on ${harnesses.defaultHarness}`);
logger.info(`Threads work in ${config.workspace}`);
logger.info(`Claude keeps its files in ${config.harnessHome.claude}, Codex in ${config.harnessHome.codex}`);
const workspaceService = new WorkspaceService(config.workspace);
const liveThreadService = new LiveThreadService(daos);
const connections = new Connections();
const tell = (connectionId: string, event: ServerEvent): void => {
  connections.tell(connectionId, event);
};
// The agents' processes that are ending, which the server waits for before it stops.
const closingSessions = new PendingWork();
const harnessMachine = createHarnessMachine({ session: sessionFor(harnesses.harnesses, closingSessions) });
const threadMachine = createThreadMachine({
  live: liveThreadService,
  harnesses: harnesses.harnesses,
  workspace: workspaceService,
  tell,
  harnessMachine
});
const threadRegistry = createActor(createRegistryMachine({ threadMachine, tell })).start();
const threadService = new ThreadService(daos, threadRegistry, harnesses, workspaceService);
threadService.endInterruptedTurns();
const agentService = new AgentService(daos.agentDao, threadService);
const context = { db, harnesses, agentService, threadService, threadRegistry, connections };
const server = createServer(createApp(context, config.webRoot));
const socketServer = createSocketServer(server, context);

server.listen(config.port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(config.port)}`);
});

/** Keeps what was said, waits for every agent's process to end, then closes the servers and the database. */
async function shutDown(): Promise<void> {
  threadRegistry.send({ type: 'close' });
  await toPromise(threadRegistry);
  await closingSessions.settled();
  for (const client of socketServer.clients) {
    client.terminate();
  }
  socketServer.close();
  await closeServer(server);
  sqlite.close();
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
