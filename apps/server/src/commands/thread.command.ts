import type { ClientCommand } from '@cortex/protocol';

import type { LiveThreadActor } from '../actors/live-thread.actor.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import type { Connection } from '../models/connection.model.ts';

type Command<T extends ClientCommand['type']> = Extract<ClientCommand, { type: T }>;

/**
 * The thread a command is about, which the client must follow: it was sent what the thread has, so it can follow what it does. Throws
 * `NotFoundError` when there is no such thread, and `ConflictError` when the client follows another or none.
 */
function followedFor({ threadId }: ClientCommand, connection: Connection): LiveThreadActor {
  const liveThread = connection.context.liveThreadRegistryService.open(threadId);
  if (liveThread !== connection.following) {
    throw new ConflictError('Open this thread before you send to it.');
  }
  return liveThread;
}

/** Follows the thread, leaving the one before: sends it as it is, also to a client that follows it already, then every new event. */
export function subscribeToThread({ threadId }: Command<'subscribe'>, connection: Connection): void {
  connection.follow(connection.context.liveThreadRegistryService.open(threadId));
}

export function sendToThread(command: Command<'send'>, connection: Connection): void {
  followedFor(command, connection).send(command.content, command);
}

/** Its `turn_ended` tells everyone that the turn has stopped. */
export function stopThread(command: Command<'stop'>, connection: Connection): void {
  void followedFor(command, connection).stop();
}
