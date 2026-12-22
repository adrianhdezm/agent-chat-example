import type { ClientCommand } from '@cortex/protocol';

/** What the clients' commands are handed to. Each is told who sent it by the id of the connection. */
export interface Gateway {
  /** Acts on the command, or throws `ConflictError` or `NotFoundError` to refuse it. */
  handleCommand(command: ClientCommand, connectionId: string): void;
  /** The client has gone. */
  handleDisconnect(connectionId: string): void;
}
