import type { ClientCommand, ServerEvent } from '@cortex/protocol';

import { AppError } from '../../errors/app.error.ts';
import { logger } from '../../logger.ts';

/**
 * What a command that threw is answered with: a `command_rejected` that says why when a service refused it, and one that says nothing
 * for anything else, which is logged instead.
 */
export function socketExceptionFilter(err: unknown, command: ClientCommand): Extract<ServerEvent, { type: 'command_rejected' }> {
  const reason = err instanceof AppError ? err.clientMessage : undefined;
  if (reason === undefined) {
    logger.error({ err, command: command.type }, 'command failed');
  }
  return { type: 'command_rejected', threadId: command.threadId, commandId: command.commandId, reason: reason ?? 'Something went wrong' };
}
