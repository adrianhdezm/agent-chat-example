import type { Effort, ModelId, ThreadFile } from '@cortex/protocol';

import { createStateContext } from '~/state/create-state-context';
import type { OpenThreadState } from '~/state/open-thread/open-thread.reducer';

/** The open thread as the screen shows it. Changes with every piece of a reply, so only what shows the thread reads it. */
export interface OpenThreadValue extends OpenThreadState {
  readonly isConnected: boolean;
}

/**
 * Which thread is open, and whether the server is there: what the layout's sidebar needs. A reply as it is written leaves it as it is,
 * so the sidebar is not drawn again for it.
 */
export type OpenThreadSummary = Pick<OpenThreadValue, 'threadId' | 'isConnected'>;

/** What goes with a message. */
export interface SendOptions {
  readonly files?: readonly ThreadFile[];
  /** The message of the user's that this one takes the place of, by its id: the thread is rewound to it first. */
  readonly rewindTo?: string;
}

/** What changes the open thread. Each changes only with what it depends on: the thread, the connection or a choice. */
export interface OpenThreadActions {
  readonly open: (threadId: string) => void;
  /** Closes the thread if it is the one that is open by now. */
  readonly close: (threadId: string) => void;
  /** Sends a message, with files the thread has by then. */
  readonly send: (content: string, options?: SendOptions) => void;
  /** Sends a message that was written elsewhere than in the message box, which keeps what it has. */
  readonly sendAside: (content: string) => void;
  /** Asks the agent to end its turn where it is. */
  readonly stop: () => void;
  /** Takes the message of the user's with that id, and everything after it, out of the thread. */
  readonly rewind: (messageId: string) => void;
  /** Has the thread take the skills of its agent again, as they are by now. */
  readonly updateSkills: () => void;
  /**
   * Has a message that waits go to the agent in the turn under way, as soon as the agent uses a tool, or start the next turn. The
   * message is named by the id of its `send`, as it is for the two below.
   */
  readonly sendNow: (sendId: string) => void;
  /** Takes a message that waits out of the queue, unsaid. */
  readonly unqueue: (sendId: string) => void;
  /** Takes a message that waits out of the queue and into the message box, to be said in another wording. */
  readonly editQueued: (sendId: string) => void;
  /** Picks the agent the thread is to be with, which its first message sends. */
  readonly chooseAgent: (agentId: string) => void;
  /** Picks the model the thread is to go on with, which its next message sends. */
  readonly chooseModel: (model: ModelId) => void;
  /** Picks the effort that model is to work with, which the next message sends too. */
  readonly chooseEffort: (effort: Effort) => void;
  /** Takes the model and the effort that are picked back: the thread stays as it is. */
  readonly undoSwitch: () => void;
}

/** The open thread, from the nearest `OpenThreadProvider`. */
export const [OpenThreadContext, useOpenThread] = createStateContext<OpenThreadValue>('useOpenThread', 'OpenThreadProvider');

/** Which thread is open, from the same provider. */
export const [OpenThreadSummaryContext, useOpenThreadSummary] = createStateContext<OpenThreadSummary>(
  'useOpenThreadSummary',
  'OpenThreadProvider'
);

/** What changes it, from the same provider. */
export const [OpenThreadActionsContext, useOpenThreadActions] = createStateContext<OpenThreadActions>(
  'useOpenThreadActions',
  'OpenThreadProvider'
);
