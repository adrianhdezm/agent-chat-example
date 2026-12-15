import type { LiveThreadRegistry } from '../real-time/live-thread-registry.ts';
import type { ThreadStore } from '../storage/thread-store.ts';

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext {
  readonly store: ThreadStore;
  readonly liveThreadRegistry: LiveThreadRegistry;
}
