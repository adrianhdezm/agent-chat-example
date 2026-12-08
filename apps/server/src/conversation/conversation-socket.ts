import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientEvent, type ServerEvent, clientEventSchema } from '@agent-chat/shared';

import { isLocalRequest } from '../helpers/local-request.helper.ts';
import { logger } from '../logger.ts';
import type { ConversationSession } from './conversation-session.ts';
import type { ConversationSessions } from './conversation-sessions.ts';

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

/** Connects one client, which follows one conversation at a time: opening another leaves the one before. */
function handleConnection(socket: WebSocket, sessions: ConversationSessions): void {
  let current: ConversationSession | undefined;

  const send = (event: ServerEvent): void => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  };

  const follow = (session: ConversationSession): void => {
    current?.unsubscribe(send);
    current = session;
    session.subscribe(send);
  };

  socket.on('message', (data) => {
    const event = readClientEvent(data);
    if (!event) {
      send({ type: 'error', conversationId: null, message: 'Invalid message' });
      return;
    }
    const session = sessions.open(event.conversationId);
    if (!session) {
      send({ type: 'error', conversationId: event.conversationId, message: 'Conversation not found' });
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
      send({ type: 'error', conversationId: event.conversationId, message: 'The agent is still working on your last message' });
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

/** Serves the conversation protocol at `/ws` on the HTTP server. */
export function createConversationSocket(server: Server, sessions: ConversationSessions): WebSocketServer {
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
