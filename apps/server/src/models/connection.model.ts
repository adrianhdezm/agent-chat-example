import type { ServerEvent } from '@cortex/protocol';

import type { AppContext } from './app-context.model.ts';

/** One client on the WebSocket, as the commands see it: it follows one thread at a time. */
export interface Connection {
  /** What the thread machines know the client by. */
  readonly id: string;
  readonly context: AppContext;
  /** The id of the thread it follows, if any. */
  readonly following: string | undefined;
  send(event: ServerEvent): void;
  /** Follows the thread, and leaves the one before: it is sent what the thread has so far, then every new event. */
  follow(threadId: string): void;
}
