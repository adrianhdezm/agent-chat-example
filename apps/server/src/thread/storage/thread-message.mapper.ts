import type { ThreadMessage } from '@cortex/protocol';

import type { ThreadMessageModel } from './thread-message.schema.ts';

export function toThreadMessage({ id, threadId, role, content, seq, commandId, createdAt }: ThreadMessageModel): ThreadMessage {
  return { id, threadId, role, content, seq, commandId, createdAt: createdAt.toISOString() };
}
