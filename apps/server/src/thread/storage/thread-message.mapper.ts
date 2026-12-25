import { type ThreadFile, type ThreadMessage, effortSchema, modelIdSchema } from '@cortex/protocol';

import type { ThreadMessageModel } from './thread-message.schema.ts';

/** A message as the clients get it, with the files that go with it. One whose model or effort is no longer one there is says none. */
export function toThreadMessage(message: ThreadMessageModel, files: readonly ThreadFile[]): ThreadMessage {
  const { id, threadId, role, content, seq, commandId, model, effort, createdAt } = message;
  return {
    id,
    threadId,
    role,
    content,
    files: [...files],
    seq,
    commandId,
    model: modelIdSchema.safeParse(model).data ?? null,
    effort: effortSchema.safeParse(effort).data ?? null,
    createdAt: createdAt.toISOString()
  };
}
