import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { createActor, toPromise } from 'xstate';

import { type HarnessId, type ServerEvent, harnessIdSchema } from '@cortex/protocol';

import { AgentDao } from './agent/agent.dao.ts';
import { addAgentRoutes } from './agent/agent.routes.ts';
import { AgentService } from './agent/agent.service.ts';
import { type Config, readConfig } from './config.ts';
import { ClaudeHarnessService } from './harness/claude/claude-harness.service.ts';
import { CodexHarnessService } from './harness/codex/codex-harness.service.ts';
import { createHarnessMachine, sessionFor } from './harness/harness.actor.ts';
import { addHarnessRoutes } from './harness/harness.routes.ts';
import type { Harness, HarnessChoice } from './harness/harness.ts';
import { PendingWork } from './harness/pending-work.ts';
import { applyMigrations, createDbClient } from './platform/database/client.ts';
import { createApp } from './platform/http/app.ts';
import { closeServer } from './platform/http/close-server.ts';
import { addHealthRoutes } from './platform/http/health.routes.ts';
import { logger } from './platform/logger.ts';
import { Connections } from './platform/socket/connections.ts';
import { createSocketServer } from './platform/socket/socket-server.ts';
import { ThreadMessageDao } from './thread/storage/thread-message.dao.ts';
import { ThreadSessionDao } from './thread/storage/thread-session.dao.ts';
import { ThreadToolCallDao } from './thread/storage/thread-tool-call.dao.ts';
import { ThreadTurnDao } from './thread/storage/thread-turn.dao.ts';
import { ThreadDao } from './thread/storage/thread.dao.ts';
import { createRegistryMachine } from './thread/thread-registry.actor.ts';
import { createThreadMachine } from './thread/thread.actor.ts';
import { ThreadCommands } from './thread/thread.commands.ts';
import { addThreadRoutes } from './thread/thread.routes.ts';
import { ThreadService } from './thread/thread.service.ts';
import { WorkspaceService } from './thread/workspace.service.ts';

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
const agentService = new AgentService(new AgentDao(db), {
  // First, so that no thread is left with an agent that is gone.
  beforeDelete: (agentId) => {
    threadService.moveToBuiltIn(agentId);
  }
});
// The threads and their registry need each other: the service reads the registry only once both are built.
const threadService = new ThreadService({
  daos,
  agents: agentService,
  registry: () => threadRegistry,
  choice: harnesses,
  workspace: workspaceService
});
const connections = new Connections();
const tell = (connectionId: string, event: ServerEvent): void => {
  connections.tell(connectionId, event);
};
// The agents' processes that are ending, which the server waits for before it stops.
const closingSessions = new PendingWork();
const harnessMachine = createHarnessMachine({ session: sessionFor(harnesses.harnesses, closingSessions) });
const threadMachine = createThreadMachine({
  threads: threadService,
  harnesses: harnesses.harnesses,
  workspace: workspaceService,
  tell,
  harnessMachine
});
const threadRegistry = createActor(createRegistryMachine({ threadMachine, tell })).start();
threadService.endInterruptedTurns();
threadRegistry.on('threads_changed', () => {
  connections.tellAll({ type: 'threads_changed' });
});
agentService.onAgentsChange(() => {
  connections.tellAll({ type: 'agents_changed' });
});
const app = createApp((routes) => {
  addHealthRoutes(routes, db);
  addHarnessRoutes(routes, harnesses);
  addAgentRoutes(routes, agentService);
  addThreadRoutes(routes, threadService);
}, config.webRoot);
const server = createServer(app);
const socketServer = createSocketServer(server, {
  connections,
  commands: new ThreadCommands({ threads: threadService, registry: threadRegistry })
});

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
