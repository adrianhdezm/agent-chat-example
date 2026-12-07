import type { ChatSessions } from '../chat/chat-sessions.ts';
import type { ChatStore } from '../chat/chat-store.ts';

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext {
  readonly store: ChatStore;
  readonly sessions: ChatSessions;
}
