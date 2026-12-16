import { once } from 'node:events';
import { WebSocket } from 'ws';

import { type ClientCommand, type ServerEvent, serverEventSchema } from '@agent-chat/protocol';

/** A WebSocket client that keeps every event it received, checked against the protocol. */
export class TestClient {
  readonly events: ServerEvent[] = [];
  readonly #socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on('message', (data: Buffer) => this.events.push(serverEventSchema.parse(JSON.parse(data.toString()))));
  }

  static async connect(url: string): Promise<TestClient> {
    const client = new TestClient(new WebSocket(url));
    await once(client.#socket, 'open');
    return client;
  }

  send(command: ClientCommand): void {
    this.sendRaw(JSON.stringify(command));
  }

  sendRaw(data: string): void {
    this.#socket.send(data);
  }

  ofType<T extends ServerEvent['type']>(type: T): Extract<ServerEvent, { type: T }>[] {
    return this.events.filter((event): event is Extract<ServerEvent, { type: T }> => event.type === type);
  }
}
