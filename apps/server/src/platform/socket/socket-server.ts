import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientCommand, type ServerEvent, clientCommandSchema } from '@cortex/protocol';

import { ConflictError } from '../errors/conflict-error.ts';
import { NotFoundError } from '../errors/not-found-error.ts';
import { isLocalRequest } from '../http/local-request.ts';
import { logger } from '../logger.ts';
import type { Connections } from './connections.ts';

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

/** Why a command was refused, for the client; undefined for what is not the client's to know. */
function reasonOf(err: unknown): string | undefined {
  if (err instanceof NotFoundError) {
    return `${err.resource} not found`;
  }
  return err instanceof ConflictError ? err.message : undefined;
}

/** What the clients' commands are handed to. Each is told who sent it by the id of the connection. */
export interface Gateway {
  /** Acts on the command, or throws `ConflictError` or `NotFoundError` to refuse it. */
  handleCommand(command: ClientCommand, connectionId: string): void;
  /** The client has gone. */
  handleDisconnect(connectionId: string): void;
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
      const reason = reasonOf(err);
      if (reason === undefined) {
        logger.error({ err, command: command.type }, 'command failed');
      }
      send({
        type: 'command_rejected',
        threadId: command.threadId,
        commandId: command.commandId,
        reason: reason ?? 'Something went wrong'
      });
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
