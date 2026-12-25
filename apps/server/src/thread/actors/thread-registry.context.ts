import type { ActorRefFrom, DoneActorEvent, ErrorActorEvent } from 'xstate';

import type { SentMessage } from '@cortex/protocol';

import type { ThreadMachine } from './thread.actor.ts';

/** A live thread, as the registry holds it. */
export type ThreadRef = ActorRefFrom<ThreadMachine>;

/** What the registry holds: the actor of each live thread, by the thread's id. */
export interface RegistryContext {
  readonly threads: Readonly<Record<string, ThreadRef>>;
}

/**
 * What the registry hears. Facts say what `ThreadService` has already done to a row, and cannot be refused. Commands come from the
 * clients through it, which has refused what it can before it sends one: a thread that is gone, an agent the thread cannot change to.
 */
export type RegistryEvent =
  | { readonly type: 'thread_created'; readonly threadId: string }
  | { readonly type: 'thread_updated'; readonly threadId: string }
  | { readonly type: 'thread_deleted'; readonly threadId: string }
  | { readonly type: 'thread_rewound'; readonly threadId: string }
  | { readonly type: 'agent_replaced'; readonly threadIds: readonly string[] }
  | { readonly type: 'mcp_server_failed'; readonly threadId: string; readonly message: string }
  | { readonly type: 'subscribe'; readonly threadId: string; readonly connectionId: string; readonly isLooking: boolean }
  | { readonly type: 'look'; readonly threadId: string; readonly connectionId: string; readonly isLooking: boolean }
  | { readonly type: 'unsubscribe'; readonly threadId: string; readonly connectionId: string }
  | ({ readonly type: 'send'; readonly threadId: string } & SentMessage)
  | { readonly type: 'stop'; readonly threadId: string }
  | { readonly type: 'send_now'; readonly threadId: string; readonly sendId: string }
  | { readonly type: 'unqueue'; readonly threadId: string; readonly sendId: string; readonly keepsFiles: boolean }
  | { readonly type: 'status_changed'; readonly threadId: string }
  | { readonly type: 'close' }
  | ThreadEnded;

/** What is passed on to the thread it names: the clients' commands, that its row is gone, or holds less than it did, and what failed its agent. */
export type ForThread = Extract<
  RegistryEvent,
  {
    type:
      | 'subscribe'
      | 'look'
      | 'unsubscribe'
      | 'send'
      | 'stop'
      | 'send_now'
      | 'unqueue'
      | 'thread_deleted'
      | 'thread_rewound'
      | 'mcp_server_failed';
  }
>;

/** XState's own events for a thread actor that ended, or failed: each names the actor by its id, which is its thread's. */
export type ThreadEnded = DoneActorEvent | ErrorActorEvent;

/** What the registry says to whoever listens: the list of threads has changed, or the status of one in it. */
export interface RegistryEmitted {
  readonly type: 'threads_changed';
}
