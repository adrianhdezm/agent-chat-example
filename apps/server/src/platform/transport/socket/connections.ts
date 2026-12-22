import type { ServerEvent } from '@cortex/protocol';

/** The clients on the WebSocket, each by an id the socket server gives it, so that a machine can tell one of them by its id alone. */
export class Connections {
  readonly #sends = new Map<string, (event: ServerEvent) => void>();

  add(connectionId: string, send: (event: ServerEvent) => void): void {
    this.#sends.set(connectionId, send);
  }

  remove(connectionId: string): void {
    this.#sends.delete(connectionId);
  }

  /** Tells one client; one that has gone is told nothing. */
  notify(connectionId: string, event: ServerEvent): void {
    this.#sends.get(connectionId)?.(event);
  }

  /** Tells every client. */
  broadcast(event: ServerEvent): void {
    for (const send of this.#sends.values()) {
      send(event);
    }
  }
}
