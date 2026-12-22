import type { IncomingMessage, Server } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { type ClientCommand, type ServerEvent, clientCommandSchema } from '@cortex/protocol';

import { sendToThread, stopThread, subscribeToThread } from './commands/thread.command.ts';
import { isLocalRequest } from './helpers/local-request.helper.ts';
import { logger } from './logger.ts';
import type { AppContext } from './models/app-context.model.ts';
import { ConflictError } from './models/conflict-error.model.ts';
import type { Connection } from './models/connection.model.ts';
import { NotFoundError } from './models/not-found-error.model.ts';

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

const THREAD_GONE = 'This thread is gone. Start a new one to go on.';

/** Why a command was refused, for the client; undefined for what is not the client's to know. */
function reasonOf(err: unknown): string | undefined {
  if (err instanceof NotFoundError) {
    return err.resource === 'Thread' ? THREAD_GONE : `${err.resource} not found`;
  }
  return err instanceof ConflictError ? err.message : undefined;
}

function runCommand(command: ClientCommand, connection: Connection): void {
  switch (command.type) {
    case 'subscribe':
      subscribeToThread(command, connection);
      break;
    case 'send':
      sendToThread(command, connection);
      break;
    case 'stop':
      stopThread(command, connection);
      break;
  }
}

/**
 * Connects one client, which follows one thread at a time: opening another leaves the one before. The thread machines know it by an
 * id, through which `context.connections` tells it what is for it.
 */
function handleConnection(socket: WebSocket, context: AppContext): void {
  const connectionId = crypto.randomUUID();
  let following: string | undefined;
  const send = (event: ServerEvent): void => {
    sendEvent(socket, event);
  };
  const leave = (): void => {
    // Once the server stops, the registry is done and nobody is followed.
    if (following !== undefined && context.threadRegistry.getSnapshot().status === 'active') {
      context.threadRegistry.send({ type: 'unsubscribe', threadId: following, connectionId });
    }
  };
  context.connections.add(connectionId, send);
  const connection: Connection = {
    id: connectionId,
    context,
    get following() {
      return following;
    },
    send,
    follow(threadId) {
      leave();
      following = threadId;
      context.threadRegistry.send({ type: 'subscribe', threadId, connectionId });
    }
  };

  socket.on('message', (data) => {
    const command = readClientCommand(data);
    if (!command) {
      send({ type: 'command_rejected', threadId: null, commandId: null, reason: 'Invalid message' });
      return;
    }
    try {
      runCommand(command, connection);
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
    leave();
    context.connections.remove(connectionId);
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

/** Serves the thread protocol at `/ws` on the HTTP server. */
export function createSocketServer(server: Server, context: AppContext): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => isLocalRequest(req.headers)
  });
  const heartbeat = startHeartbeat(wss);
  wss.on('connection', (socket) => {
    handleConnection(socket, context);
  });
  const sendToAll = (event: ServerEvent): void => {
    for (const client of wss.clients) {
      sendEvent(client, event);
    }
  };
  context.threadRegistry.on('threads_changed', () => {
    sendToAll({ type: 'threads_changed' });
  });
  context.agentService.onAgentsChange(() => {
    sendToAll({ type: 'agents_changed' });
  });
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
