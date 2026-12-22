import type { ServerEvent } from '@cortex/protocol';

import type { RegistryEvent } from './thread-registry.context.ts';
import type { ThreadMachine } from './thread.actor.ts';
import type { ThreadEvent } from './thread.context.ts';

/** What the registry is given when it is made. */
export interface RegistryDeps {
  readonly threadMachine: ThreadMachine;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/** What a command or fact asks of the thread it names, as that thread takes it. */
export function forThread(event: RegistryEvent): ThreadEvent | undefined {
  switch (event.type) {
    case 'subscribe':
    case 'unsubscribe':
      return { type: event.type, connectionId: event.connectionId };
    case 'send':
      return { type: 'send', content: event.content, commandId: event.commandId };
    case 'stop':
    case 'thread_deleted':
      return { type: event.type };
    default:
      return undefined;
  }
}

/** The thread an event names: its own, or the actor's that ended, which XState names by its id. */
export function threadIdOf(event: object): string | undefined {
  if ('threadId' in event && typeof event.threadId === 'string') {
    return event.threadId;
  }
  return 'actorId' in event && typeof event.actorId === 'string' ? event.actorId : undefined;
}
