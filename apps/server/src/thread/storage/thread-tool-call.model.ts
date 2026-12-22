import type { z } from 'zod';

import type { ThreadToolCall } from '@cortex/protocol';

import type { createThreadToolCallInputSchema, selectThreadToolCallSchema } from './thread-tool-call.schema.ts';

/** A tool call of a thread, as it is saved. */
export type ThreadToolCallModel = z.infer<typeof selectThreadToolCallSchema>;
export type CreateThreadToolCallInput = z.infer<typeof createThreadToolCallInputSchema>;

export function toThreadToolCall(model: ThreadToolCallModel): ThreadToolCall {
  const { toolUseId, toolName, nativeToolName, toolInput, status, seq } = model;
  return { toolUseId, toolName, nativeToolName, toolInput, status, seq };
}
