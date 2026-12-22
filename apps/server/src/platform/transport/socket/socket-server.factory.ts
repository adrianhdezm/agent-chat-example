import type { IncomingMessage, Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

import { type ServerEvent, clientCommandSchema } from '@cortex/protocol';

import { logger } from '../../logger.ts';
import { LocalOnlyGuard } from '../guards/local-only.guard.ts';
import { MAX_PAYLOAD_BYTES } from '../transport.constants.ts';
import type { Connections } from './connections.ts';
import type { Gateway } from './gateway.interface.ts';
import { socketExceptionFilter } from './socket-exception.filter.ts';
import { startHeartbeat } from './socket-heartbeat.ts';

/** What the socket server is given. */
export interface SocketServerOptions {
  /** Filled here, for the rest of the server to tell the clients through. */
  readonly connections: Connections;
  readonly gateway: Gateway;
}

/**
 * Serves the WebSocket at `/ws` on the HTTP server. It knows what a command looks like, and nothing of what one does. Each client
 * is known to the rest of the server by an id, through which `connections` tells it what is for it.
 */
export function createSocketServer(server: Server, { connections, gateway }: SocketServerOptions): WebSocketServer {
  const guard = new LocalOnlyGuard();
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ req }: { req: IncomingMessage }) => guard.canActivate(req.headers)
  });
  const heartbeat = startHeartbeat(wss);

  wss.on('connection', (socket) => {
    const connectionId = crypto.randomUUID();
    const send = (event: ServerEvent): void => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(event));
      }
    };
    connections.add(connectionId, send);

    socket.on('message', (data) => {
      let json: unknown;
      try {
        // ws hands over a Buffer unless `binaryType` is changed, and its toString is the text.
        // eslint-disable-next-line @typescript-eslint/no-base-to-string
        json = JSON.parse(data.toString());
      } catch {
        json = undefined;
      }
      // What is no JSON is no command either.
      const command = clientCommandSchema.safeParse(json).data;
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
  });
  wss.on('close', () => {
    clearInterval(heartbeat);
  });
  return wss;
}
