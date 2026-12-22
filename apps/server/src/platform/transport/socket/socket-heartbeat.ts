import type { WebSocket, WebSocketServer } from 'ws';

import { HEARTBEAT_MS } from '../transport.constants.ts';

/** Drops the clients that went away without closing: each must answer one ping before the next. Gives the timer to clear as the server closes. */
export function startHeartbeat(wss: WebSocketServer): NodeJS.Timeout {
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
