import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { createClaudeAgentStarter } from './agent/claude-agent.ts';
import { createApp } from './app.ts';
import { ChatSessions } from './chat/chat-sessions.ts';
import { createChatSocket } from './chat/chat-socket.ts';
import { ChatStore } from './chat/chat-store.ts';
import { logger } from './logger.ts';

const HOST = '127.0.0.1';
const ROOT = path.resolve(import.meta.dirname, '../../..');

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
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

// The Agent SDK reads the key from the environment itself; checking here fails at start instead of in the first chat.
requireEnv('ANTHROPIC_API_KEY');
const port = Number(requireEnv('PORT'));
const webRoot = findWebRoot();

const workspace = path.join(ROOT, 'workspace');
mkdirSync(workspace, { recursive: true });

const store = new ChatStore();
const sessions = new ChatSessions(store, createClaudeAgentStarter(workspace));
const server = createServer(createApp({ store, sessions }, webRoot));
const socket = createChatSocket(server, sessions);

server.listen(port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(port)}`);
});

function shutDown(): void {
  sessions.closeAll();
  for (const client of socket.clients) {
    client.terminate();
  }
  socket.close();
  server.close();
}

process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
