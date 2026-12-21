import { once } from 'node:events';
import { WebSocket } from 'ws';

import { type ClientCommand, type ServerEvent, serverEventSchema } from '@cortex/protocol';

/** A command as a test writes it: the client makes the id when the test does not. */
type CommandWithoutId = ClientCommand extends infer C
  ? C extends { commandId: string }
    ? Omit<C, 'commandId'> & { commandId?: string }
    : never
  : never;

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

  /** Sends a command, with an id of its own unless the test gives one; gives back the id. */
  send(command: CommandWithoutId): string {
    const sent = { commandId: crypto.randomUUID(), ...command };
    this.sendRaw(JSON.stringify(sent));
    return sent.commandId;
  }

  sendRaw(data: string): void {
    this.#socket.send(data);
  }

  ofType<T extends ServerEvent['type']>(type: T): Extract<ServerEvent, { type: T }>[] {
    return this.events.filter((event): event is Extract<ServerEvent, { type: T }> => event.type === type);
  }
}
