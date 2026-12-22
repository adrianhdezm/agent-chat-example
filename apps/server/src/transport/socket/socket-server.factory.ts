import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientCommand, type ServerEvent, clientCommandSchema } from '@cortex/protocol';

import { logger } from '../../logger.ts';
import { isLocalRequest } from '../guards/local-only.guard.ts';
import { HEARTBEAT_MS, MAX_PAYLOAD_BYTES } from '../transport.constants.ts';
import type { Connections } from './connections.ts';
import type { Gateway } from './gateway.interface.ts';
import { socketExceptionFilter } from './socket-exception.filter.ts';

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

/** What the socket server is given. */
export interface SocketServerDeps {
  /** Filled here, for the rest of the server to tell the clients through. */
  readonly connections: Connections;
  readonly gateway: Gateway;
}

/** Connects one client, known to the rest of the server by an id, through which `connections` tells it what is for it. */
function handleConnection(socket: WebSocket, { connections, gateway }: SocketServerDeps): void {
  const connectionId = crypto.randomUUID();
  const send = (event: ServerEvent): void => {
    sendEvent(socket, event);
  };
  connections.add(connectionId, send);

  socket.on('message', (data) => {
    const command = readClientCommand(data);
    if (!command) {
      send({ type: 'command_rejected', threadId: null, commandId: null, reason: 'Invalid message' });
      return;
    }
    try {
      gateway.handleCommand(command, connectionId);
    } catch (err) {
      send(socketExceptionFilter(err, command));
    }
  });
  socket.on('close', () => {
    gateway.handleDisconnect(connectionId);
    connections.remove(connectionId);
  });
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

/** Serves the WebSocket at `/ws` on the HTTP server. It knows what a command looks like, and nothing of what one does. */
export function createSocketServer(server: Server, deps: SocketServerDeps): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => isLocalRequest(req.headers)
  });
  const heartbeat = startHeartbeat(wss);
  wss.on('connection', (socket) => {
    handleConnection(socket, deps);
  });
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
