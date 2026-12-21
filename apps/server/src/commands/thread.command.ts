import type { ClientCommand } from '@cortex/protocol';

import type { LiveThread } from '../actors/live-thread.actor.ts';
import type { Connection } from '../models/connection.model.ts';

type Command<T extends ClientCommand['type']> = Extract<ClientCommand, { type: T }>;

/** The thread a command is about, which the client then follows if it did not yet. */
function openFor({ threadId }: ClientCommand, connection: Connection): LiveThread {
  const liveThread = connection.context.liveThreadRegistry.open(threadId);
  if (liveThread !== connection.following) {
    connection.follow(liveThread);
  }
  return liveThread;
}

/** Sends the thread as it is, also to a client that follows it already, then every new event. */
export function subscribeToThread({ threadId }: Command<'subscribe'>, connection: Connection): void {
  connection.follow(connection.context.liveThreadRegistry.open(threadId));
}

export function sendToThread(command: Command<'send'>, connection: Connection): void {
  openFor(command, connection).send(command.content, command);
}

/** Its `turn_ended` tells everyone that the turn has stopped. */
export function stopThread(command: Command<'stop'>, connection: Connection): void {
  void openFor(command, connection).stop();
}
