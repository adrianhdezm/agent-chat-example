import type { ThreadSessions } from '../thread/thread-sessions.ts';
import type { ThreadStore } from '../thread/thread-store.ts';

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext {
  readonly store: ThreadStore;
  readonly sessions: ThreadSessions;
}
