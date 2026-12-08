import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientEvent, type ServerEvent, clientEventSchema } from '@agent-chat/shared';

import { isLocalRequest } from '../helpers/local-request.helper.ts';
import { logger } from '../logger.ts';
import type { ThreadSession } from './thread-session.ts';
import type { ThreadSessions } from './thread-sessions.ts';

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
function handleConnection(socket: WebSocket, sessions: ThreadSessions): void {
  let current: ThreadSession | undefined;

  const send = (event: ServerEvent): void => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  };

  const follow = (session: ThreadSession): void => {
    current?.unsubscribe(send);
    current = session;
    session.subscribe(send);
  };

  socket.on('message', (data) => {
    const event = readClientEvent(data);
    if (!event) {
      send({ type: 'error', threadId: null, message: 'Invalid message' });
      return;
    }
    const session = sessions.open(event.threadId);
    if (!session) {
      send({ type: 'error', threadId: event.threadId, message: 'Thread not found' });
      return;
    }
    if (event.type === 'stop') {
      session.stop();
      return;
    }
    if (event.type === 'subscribe' || session !== current) {
      follow(session);
    }
    if (event.type === 'send' && !session.send(event.content)) {
      send({ type: 'error', threadId: event.threadId, message: 'The agent is still working on your last message' });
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
export function createThreadSocket(server: Server, sessions: ThreadSessions): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => isLocalRequest(req.headers)
  });
  const heartbeat = startHeartbeat(wss);
  wss.on('connection', (socket) => {
    handleConnection(socket, sessions);
  });
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
