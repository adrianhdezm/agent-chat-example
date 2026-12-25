import type { ForThread } from './thread-registry.context.ts';
import type { ThreadEvent } from './thread.context.ts';

/** What a command or fact asks of the thread it names, as that thread takes it. */
export function forThread(event: ForThread): ThreadEvent {
  switch (event.type) {
    case 'subscribe':
    case 'look':
      return { type: event.type, connectionId: event.connectionId, isLooking: event.isLooking };
    case 'unsubscribe':
      return { type: event.type, connectionId: event.connectionId };
    case 'send':
      return { type: 'send', content: event.content, commandId: event.commandId };
    case 'send_now':
    case 'unqueue':
      return { type: event.type, sendId: event.sendId };
    case 'mcp_server_failed':
      return { type: event.type, message: event.message };
    case 'stop':
    case 'thread_deleted':
    case 'thread_rewound':
      return { type: event.type };
  }
}
