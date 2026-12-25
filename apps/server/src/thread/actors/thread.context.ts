import type { ActorRef, ActorRefFrom, Snapshot } from 'xstate';

import type { QueuedMessage, SentMessage, ThreadAgent } from '@cortex/protocol';

import type { AgentProfile, HarnessEvent, HarnessFailure } from '../../harness/harness.interface.ts';
import type { HarnessService } from '../../harness/harness.service.ts';

/** What a thread tells the actor it was started by: its status changed, which the list of threads shows. */
export interface ThreadStatusChanged {
  readonly type: 'status_changed';
  readonly threadId: string;
}

/** The actor a thread reports to: whatever takes what it tells, as the registry does. */
export type ThreadParent = ActorRef<Snapshot<unknown>, ThreadStatusChanged>;

/** What a thread machine is started with: its thread, and the actor it reports to. */
export interface ThreadInput {
  readonly threadId: string;
  readonly parent: ThreadParent;
}

/** A message on its way to the agent, and whether the agent will not know what was said before it. */
export interface Pending extends SentMessage {
  readonly isForgotten: boolean;
}

export interface ThreadContext extends ThreadInput {
  /** The harness actor, while one is up. */
  readonly harness: ActorRefFrom<HarnessService['machine']> | undefined;
  /** The agent the harness was started for. */
  readonly sessionAgent: ThreadAgent | undefined;
  /** What the harness was started with: its session keeps that model and that effort. */
  readonly sessionProfile: AgentProfile | undefined;
  /** The agent that is finishing a turn after the thread was moved to another one. */
  readonly leavingAgent: ThreadAgent | undefined;
  readonly pending: Pending | undefined;
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for. Those that were asked
   * to go now are first, and are for the turn under way: they go to the agent with the next tool it uses.
   */
  readonly queue: readonly QueuedMessage[];
  /** The tool calls of the turn that have started and not finished, by their ids: the agent takes a message in once one has. */
  readonly toolsUnderWay: readonly string[];
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  readonly partialReply: string;
  /** The ids of the connections that follow the thread, each told every event. */
  readonly subscribers: readonly string[];
  /** Those of them whose page is in sight: only they see what the agent finishes. */
  readonly watchers: readonly string[];
}

/** What a thread's state says of it, whichever state that is: `working` while its agent is on a turn. */
export type ThreadTag = 'working';

export type ThreadEvent =
  | { readonly type: 'subscribe'; readonly connectionId: string; readonly isLooking: boolean }
  /** The page of a client that follows the thread went out of sight, or is back. */
  | { readonly type: 'look'; readonly connectionId: string; readonly isLooking: boolean }
  | { readonly type: 'unsubscribe'; readonly connectionId: string }
  | ({ readonly type: 'send' } & SentMessage)
  | { readonly type: 'stop' }
  /** A message that waits, named by the id of its `send`, is to go to the agent in the turn under way. */
  | { readonly type: 'send_now'; readonly sendId: string }
  /** A message that waits, named the same way, is not to be said after all, or in another wording: its files are then kept. */
  | { readonly type: 'unqueue'; readonly sendId: string; readonly keepsFiles: boolean }
  | { readonly type: 'agent_replaced' }
  | { readonly type: 'thread_deleted' }
  /** What is kept of the thread was cut back to an earlier message, and its session is to go back with it. */
  | { readonly type: 'thread_rewound' }
  /** An MCP server of its agent could not be asked, and why. */
  | { readonly type: 'mcp_server_failed'; readonly message: string }
  | { readonly type: 'close' }
  | { readonly type: 'harness_missing'; readonly message: string }
  /** Raised when something may have left the thread with nothing to do. */
  | { readonly type: 'check_idle' }
  | HarnessEvent
  | HarnessFailure;
