import type { WebSocketServer } from 'ws';

/** Closes the WebSocket server and drops every client at once: none has anything under way that the server waits for. */
export function closeSocketServer(socketServer: WebSocketServer): void {
  for (const client of socketServer.clients) {
    client.terminate();
  }
  socketServer.close();
}
