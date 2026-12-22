import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { AgentController, AgentService } from './agent/index.ts';
import { readConfig } from './config.ts';
import { HarnessController, HarnessService } from './harness/index.ts';
import { applyMigrations, createDbClient } from './platform/database/client.ts';
import { createApp } from './platform/http/app.ts';
import { closeServer } from './platform/http/close-server.ts';
import { HealthController } from './platform/http/health.controller.ts';
import { logger } from './platform/logger.ts';
import { Connections } from './platform/socket/connections.ts';
import { createSocketServer } from './platform/socket/socket-server.ts';
import { ThreadController, WorkspaceService, startThreads } from './thread/index.ts';

const HOST = '127.0.0.1';

const config = readConfig();
const { databaseFile, harnessHome } = config;

mkdirSync(harnessHome.claude, { recursive: true });
mkdirSync(harnessHome.codex, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

const harnesses = HarnessService.fromSettings({
  ...config,
  // The keys, and the threads.
  appFiles: [path.join(config.root, '.env'), databaseFile, `${databaseFile}-wal`, `${databaseFile}-shm`]
});
logger.info(`Harnesses: ${harnesses.list().join(', ')}; new threads run on ${harnesses.defaultHarness}`);
logger.info(`Threads work in ${config.workspace}`);
logger.info(`Claude keeps its files in ${harnessHome.claude}, Codex in ${harnessHome.codex}`);

const connections = new Connections();
const agents = new AgentService(db, {
  // First, so that no thread is left with an agent that is gone.
  beforeDelete: (agentId) => {
    threads.service.moveToBuiltIn(agentId);
  }
});
const threads = startThreads({
  db,
  agents,
  harnesses,
  workspace: new WorkspaceService(config.workspace),
  tell: (connectionId, event) => {
    connections.tell(connectionId, event);
  }
});
threads.registry.on('threads_changed', () => {
  connections.tellAll({ type: 'threads_changed' });
});
agents.onAgentsChange(() => {
  connections.tellAll({ type: 'agents_changed' });
});

const controllers = [
  new HealthController(db),
  new HarnessController(harnesses),
  new AgentController(agents),
  new ThreadController(threads.service)
];
const app = createApp(controllers, config.webRoot);
const server = createServer(app);
const socketServer = createSocketServer(server, { connections, gateway: threads.gateway });

server.listen(config.port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(config.port)}`);
});

/** Closes the threads, then the servers and the database. */
async function shutDown(): Promise<void> {
  await threads.close();
  for (const client of socketServer.clients) {
    client.terminate();
  }
  socketServer.close();
  await closeServer(server);
  sqlite.close();
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
