import type { ServerEvent } from '@cortex/protocol';

import type { LiveThreadActor } from '../actors/live-thread.actor.ts';
import type { AppContext } from './app-context.model.ts';

/** One client on the WebSocket, as the commands see it: it follows one thread at a time. */
export interface Connection {
  readonly context: AppContext;
  /** The thread it follows, if any. */
  readonly following: LiveThreadActor | undefined;
  send(event: ServerEvent): void;
  /** Follows the thread, and leaves the one before: it is sent what the thread has so far, then every new event. */
  follow(liveThread: LiveThreadActor): void;
}
