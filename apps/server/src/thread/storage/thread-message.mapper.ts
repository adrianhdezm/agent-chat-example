import { type ThreadMessage, modelIdSchema } from '@cortex/protocol';

import type { ThreadMessageModel } from './thread-message.schema.ts';

/** A message as the clients get it. One whose model is no longer one there is says none. */
export function toThreadMessage({ id, threadId, role, content, seq, commandId, model, createdAt }: ThreadMessageModel): ThreadMessage {
  return {
    id,
    threadId,
    role,
    content,
    seq,
    commandId,
    model: modelIdSchema.safeParse(model).data ?? null,
    createdAt: createdAt.toISOString()
  };
}
