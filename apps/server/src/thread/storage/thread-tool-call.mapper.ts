import type { ThreadToolCall } from '@cortex/protocol';

import type { ThreadToolCallModel } from './thread-tool-call.schema.ts';

export function toThreadToolCall(model: ThreadToolCallModel): ThreadToolCall {
  const { toolUseId, toolName, nativeToolName, toolInput, status, seq } = model;
  return { toolUseId, toolName, nativeToolName, toolInput, status, seq };
}
