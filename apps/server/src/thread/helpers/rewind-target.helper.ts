import { ConflictError } from '../../platform/errors/conflict.error.ts';
import type { ThreadMessageModel } from '../storage/thread-message.schema.ts';

/** A message of the user's that its thread can be rewound to, whether nothing was said before it, and the `send`s of all that go with it. */
export interface RewindTarget {
  readonly message: ThreadMessageModel;
  readonly isFirst: boolean;
  readonly sendIds: readonly string[];
}

/** The message with that id among those of a thread, to rewind it to. Throws `ConflictError` when the user said no such message, or it is gone. */
export function rewindTargetIn(messages: readonly ThreadMessageModel[], messageId: string): RewindTarget {
  const index = messages.findIndex(({ id, role }) => id === messageId && role === 'user');
  const message = messages[index];
  if (!message) {
    throw new ConflictError('That message is no longer in this thread.');
  }
  return { message, isFirst: index === 0, sendIds: messages.slice(index).flatMap(({ commandId }) => commandId ?? []) };
}
