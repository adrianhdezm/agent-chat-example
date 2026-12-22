import type { ClientCommand } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict-error.ts';
import type { Connection } from '../platform/socket/connection.ts';

type Command<T extends ClientCommand['type']> = Extract<ClientCommand, { type: T }>;

/**
 * Refuses a command for a thread that is gone, or that the client does not follow: it was sent what the thread has, so it can follow
 * what it does. Throws `NotFoundError` for the one and `ConflictError` for the other, before anything is sent to the thread.
 */
function requireFollowed({ threadId }: ClientCommand, connection: Connection): void {
  connection.context.threadService.get(threadId);
  if (connection.following !== threadId) {
    throw new ConflictError('Open this thread before you send to it.');
  }
}

/** Follows the thread, leaving the one before: sends it as it is, also to a client that follows it already, then every new event. */
export function subscribeToThread({ threadId }: Command<'subscribe'>, connection: Connection): void {
  connection.context.threadService.get(threadId);
  connection.follow(threadId);
}

/** The agent it chooses is taken first, or the message is refused, and nothing is sent. */
export function sendToThread(command: Command<'send'>, connection: Connection): void {
  requireFollowed(command, connection);
  const { threadId, content, commandId, agentId } = command;
  connection.context.threadService.choose(threadId, { agentId });
  connection.context.threadRegistry.send({ type: 'send', threadId, content, commandId });
}

/** Its `turn_ended` tells everyone that the turn has stopped. */
export function stopThread(command: Command<'stop'>, connection: Connection): void {
  requireFollowed(command, connection);
  connection.context.threadRegistry.send({ type: 'stop', threadId: command.threadId });
}
