import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { createApp } from './app.ts';
import { logger } from './logger.ts';
import { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import { createClaudeAgentStarter } from './services/claude-agent.service.ts';
import { createSocketServer } from './socket-server.ts';
import { ThreadStore } from './storage/thread-store.ts';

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

const workspace = path.join(ROOT, 'workspace');
mkdirSync(workspace, { recursive: true });

const store = new ThreadStore();
const liveThreadRegistry = new LiveThreadRegistry(store, createClaudeAgentStarter(workspace));
const server = createServer(createApp({ store, liveThreadRegistry }, webRoot));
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
  server.close();
}

process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
