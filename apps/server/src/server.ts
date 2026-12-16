import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { createApp } from './app.ts';
import { ThreadMessageDao } from './daos/thread-message.dao.ts';
import { ThreadSessionDao } from './daos/thread-session.dao.ts';
import { ThreadTurnDao } from './daos/thread-turn.dao.ts';
import { ThreadDao } from './daos/thread.dao.ts';
import { applyMigrations, createDbClient } from './db/client.ts';
import { logger } from './logger.ts';
import { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import { createClaudeHarness } from './services/claude-agent.service.ts';
import { createSocketServer } from './socket-server.ts';

const HOST = '127.0.0.1';
const ROOT = path.resolve(import.meta.dirname, '../../..');

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}

/** The Agent SDK reads its credentials from the environment itself; checking here fails at start instead of in the first thread. */
function requireCredentials(): void {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error('No credentials for Claude: set ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN for a gateway, in .env');
  }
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

requireCredentials();
const port = Number(requireEnv('PORT'));
const webRoot = findWebRoot();
const databaseFile = path.resolve(ROOT, requireEnv('DATABASE_URL'));

const workspace = path.join(ROOT, 'workspace');
mkdirSync(workspace, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

const daos = {
  threadDao: new ThreadDao(db),
  threadMessageDao: new ThreadMessageDao(db),
  threadTurnDao: new ThreadTurnDao(db),
  threadSessionDao: new ThreadSessionDao(db)
};
const liveThreadRegistry = new LiveThreadRegistry(daos, createClaudeHarness(workspace));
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
