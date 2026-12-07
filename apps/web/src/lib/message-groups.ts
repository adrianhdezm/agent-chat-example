import type { ChatMessage, ToolUseMessage } from '@agent-chat/shared';

export type MessageGroup = Exclude<ChatMessage, ToolUseMessage> | readonly ToolUseMessage[];

/** Joins the tool calls that follow each other, so a run of them reads as one list between the agent's words. */
export function groupMessages(messages: readonly ChatMessage[]): MessageGroup[] {
  const groups: (Exclude<ChatMessage, ToolUseMessage> | ToolUseMessage[])[] = [];
  for (const message of messages) {
    const last = groups.at(-1);
    if (message.role !== 'tool_use') {
      groups.push(message);
    } else if (Array.isArray(last)) {
      last.push(message);
    } else {
      groups.push([message]);
    }
  }
  return groups;
}
