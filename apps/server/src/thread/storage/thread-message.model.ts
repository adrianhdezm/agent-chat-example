import type { z } from 'zod';

import type { ThreadMessage } from '@cortex/protocol';

import type { createThreadMessageInputSchema, selectThreadMessageSchema } from './thread-message.schema.ts';

/** A message of a thread, as it is saved. */
export type ThreadMessageModel = z.infer<typeof selectThreadMessageSchema>;
export type CreateThreadMessageInput = z.infer<typeof createThreadMessageInputSchema>;

export function toThreadMessage({ id, threadId, role, content, seq, commandId, createdAt }: ThreadMessageModel): ThreadMessage {
  return { id, threadId, role, content, seq, commandId, createdAt: createdAt.toISOString() };
}
