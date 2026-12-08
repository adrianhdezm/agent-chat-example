import type { ConversationSessions } from '../conversation/conversation-sessions.ts';
import type { ConversationStore } from '../conversation/conversation-store.ts';

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext {
  readonly store: ConversationStore;
  readonly sessions: ConversationSessions;
}
