import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientCommand, type ServerEvent, clientCommandSchema } from '@cortex/protocol';

import { isLocalRequest } from './helpers/local-request.helper.ts';
import { logger } from './logger.ts';
import type { AgentRegistry } from './real-time/agent-registry.ts';
import type { EnvironmentRegistry } from './real-time/environment-registry.ts';
import type { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import type { LiveThread } from './real-time/live-thread.ts';

const HEARTBEAT_MS = 30_000;
const MAX_PAYLOAD_BYTES = 1024 * 1024;

function readClientCommand(data: RawData): ClientCommand | undefined {
  try {
    // ws hands over a Buffer unless `binaryType` is changed, and its toString is the text.
    // eslint-disable-next-line @typescript-eslint/no-base-to-string
    return clientCommandSchema.safeParse(JSON.parse(data.toString())).data;
  } catch {
    return undefined;
  }
}

function sendEvent(socket: WebSocket, event: ServerEvent): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(event));
  }
}

/** Connects one client, which follows one thread at a time: opening another leaves the one before. */
function handleConnection(socket: WebSocket, liveThreadRegistry: LiveThreadRegistry): void {
  let current: LiveThread | undefined;

  const send = (event: ServerEvent): void => {
    sendEvent(socket, event);
  };

  const follow = (liveThread: LiveThread): void => {
    current?.unsubscribe(send);
    current = liveThread;
    liveThread.subscribe(send);
  };

  socket.on('message', (data) => {
    const command = readClientCommand(data);
    if (!command) {
      send({ type: 'command_rejected', threadId: null, reason: 'Invalid message' });
      return;
    }
    const liveThread = liveThreadRegistry.open(command.threadId);
    if (!liveThread) {
      send({ type: 'command_rejected', threadId: command.threadId, reason: 'This thread is gone. Start a new one to go on.' });
      return;
    }
    if (command.type === 'subscribe' || liveThread !== current) {
      follow(liveThread);
    }
    if (command.type === 'send') {
      const refusal = liveThread.send(command.content, command);
      if (refusal !== undefined) {
        send({ type: 'command_rejected', threadId: command.threadId, reason: refusal });
      }
    } else if (command.type === 'stop') {
      void liveThread.stop();
    }
  });
  socket.on('close', () => current?.unsubscribe(send));
  socket.on('error', (err) => {
    logger.warn({ err }, 'socket failed');
  });

  send({ type: 'connected' });
}

/** Drops the clients that went away without closing: each must answer one ping before the next. */
function startHeartbeat(wss: WebSocketServer): NodeJS.Timeout {
  const alive = new WeakSet<WebSocket>();
  wss.on('connection', (socket) => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
  });
  return setInterval(() => {
    for (const socket of wss.clients) {
      if (alive.delete(socket)) {
        socket.ping();
      } else {
        socket.terminate();
      }
    }
  }, HEARTBEAT_MS);
}

interface SocketServerContext {
  readonly liveThreadRegistry: LiveThreadRegistry;
  readonly agentRegistry: AgentRegistry;
  readonly environmentRegistry: EnvironmentRegistry;
}

/** Serves the thread protocol at `/ws` on the HTTP server. */
export function createSocketServer(
  server: Server,
  { liveThreadRegistry, agentRegistry, environmentRegistry }: SocketServerContext
): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => isLocalRequest(req.headers)
  });
  const heartbeat = startHeartbeat(wss);
  wss.on('connection', (socket) => {
    handleConnection(socket, liveThreadRegistry);
  });
  const sendToAll = (event: ServerEvent): void => {
    for (const client of wss.clients) {
      sendEvent(client, event);
    }
  };
  liveThreadRegistry.onThreadsChange(() => {
    sendToAll({ type: 'threads_changed' });
  });
  agentRegistry.onAgentsChange(() => {
    sendToAll({ type: 'agents_changed' });
  });
  environmentRegistry.onEnvironmentsChange(() => {
    sendToAll({ type: 'environments_changed' });
  });
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
