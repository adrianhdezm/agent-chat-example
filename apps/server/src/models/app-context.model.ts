import type { TaskSessions } from '../task/task-sessions.ts';
import type { TaskStore } from '../task/task-store.ts';

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext {
  readonly store: TaskStore;
  readonly sessions: TaskSessions;
}
