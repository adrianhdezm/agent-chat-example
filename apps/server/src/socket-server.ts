import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientEvent, type ServerEvent, clientEventSchema } from '@agent-chat/shared';

import { isLocalRequest } from './helpers/local-request.helper.ts';
import { logger } from './logger.ts';
import type { LiveThreadRegistry } from './real-time/live-thread-registry.ts';
import type { LiveThread } from './real-time/live-thread.ts';

const HEARTBEAT_MS = 30_000;
const MAX_PAYLOAD_BYTES = 1024 * 1024;

function readClientEvent(data: RawData): ClientEvent | undefined {
  try {
    // ws hands over a Buffer unless `binaryType` is changed, and its toString is the text.
    // eslint-disable-next-line @typescript-eslint/no-base-to-string
    return clientEventSchema.safeParse(JSON.parse(data.toString())).data;
  } catch {
    return undefined;
  }
}

/** Connects one client, which follows one thread at a time: opening another leaves the one before. */
function handleConnection(socket: WebSocket, liveThreadRegistry: LiveThreadRegistry): void {
  let current: LiveThread | undefined;

  const send = (event: ServerEvent): void => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  };

  const follow = (liveThread: LiveThread): void => {
    current?.unsubscribe(send);
    current = liveThread;
    liveThread.subscribe(send);
  };

  socket.on('message', (data) => {
    const event = readClientEvent(data);
    if (!event) {
      send({ type: 'error', threadId: null, error: 'Invalid message' });
      return;
    }
    const liveThread = liveThreadRegistry.open(event.threadId);
    if (!liveThread) {
      send({ type: 'error', threadId: event.threadId, error: 'Thread not found' });
      return;
    }
    if (event.type === 'subscribe' || liveThread !== current) {
      follow(liveThread);
    }
    if (event.type === 'send') {
      liveThread.send(event.content);
    } else if (event.type === 'stop') {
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

/** Serves the thread protocol at `/ws` on the HTTP server. */
export function createSocketServer(server: Server, liveThreadRegistry: LiveThreadRegistry): WebSocketServer {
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
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
